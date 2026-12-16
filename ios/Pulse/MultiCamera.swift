import AVFoundation
import CoreImage
import ImageIO
import UIKit

/// Owns the native capture session. The JavaScript view polls a bounded mailbox;
/// camera frames never build up behind a slow decode.
final class MultiCamera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    private let queue = DispatchQueue(label: "pulse.capture")
    private let context = CIContext(options: [.cacheIntermediates: false])
    private let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
    private let quality = CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String)
    private var session: AVCaptureMultiCamSession?
    private var frontOutput: AVCaptureVideoDataOutput?
    private var rearOutput: AVCaptureVideoDataOutput?
    private var orientation: AVCaptureVideoOrientation = .portrait
    private var lastFrameTime: [String: Double] = [:]

    private let lock = NSLock()
    private var mailbox: [String: String] = [:]
    private var running = false

    enum CaptureFailure: LocalizedError {
        case unsupported, cameraPermission, noPair, configuration, cost, didNotStart

        var errorDescription: String? {
            switch self {
            case .unsupported: return "This iPhone does not support simultaneous camera capture."
            case .cameraPermission: return "Allow camera access for Pulse in Settings."
            case .noPair: return "iOS could not find a supported pair of front and rear cameras."
            case .configuration: return "iOS could not configure both camera outputs."
            case .cost: return "This camera pair exceeds the iPhone’s capture bandwidth."
            case .didNotStart: return "The camera session could not start."
            }
        }
    }

    func start() async throws {
        guard AVCaptureMultiCamSession.isMultiCamSupported else { throw CaptureFailure.unsupported }
        let permitted: Bool
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: permitted = true
        case .notDetermined: permitted = await AVCaptureDevice.requestAccess(for: .video)
        default: permitted = false
        }
        guard permitted else { throw CaptureFailure.cameraPermission }

        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            queue.async {
                do {
                    if self.session?.isRunning != true {
                        self.closeSession()
                        try self.configure()
                        self.session?.startRunning()
                        guard self.session?.isRunning == true else { throw CaptureFailure.didNotStart }
                        self.lock.lock()
                        self.running = true
                        self.lock.unlock()
                    }
                    continuation.resume()
                } catch {
                    self.closeSession()
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    func stop() async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            queue.async {
                self.closeSession()
                continuation.resume()
            }
        }
    }

    func setOrientation(_ value: AVCaptureVideoOrientation) {
        queue.async {
            guard self.orientation != value else { return }
            self.orientation = value
            self.frontOutput?.connections.forEach { self.orient($0) }
            self.rearOutput?.connections.forEach { self.orient($0) }
            self.lock.lock()
            self.mailbox.removeAll()
            self.lock.unlock()
        }
    }

    func takeFrames() -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        var result: [String: Any] = ["running": running]
        for (camera, frame) in mailbox { result[camera] = frame }
        mailbox.removeAll(keepingCapacity: true)
        return result
    }

    private func closeSession() {
        session?.stopRunning()
        session = nil
        frontOutput = nil
        rearOutput = nil
        lastFrameTime.removeAll()
        lock.lock()
        running = false
        mailbox.removeAll()
        lock.unlock()
    }

    private func configure() throws {
        let discovery = AVCaptureDevice.DiscoverySession(
            deviceTypes: [.builtInWideAngleCamera, .builtInTrueDepthCamera],
            mediaType: .video, position: .unspecified
        )
        let fronts = discovery.devices.filter { $0.position == .front }
        let rears = discovery.devices.filter { $0.position == .back && $0.deviceType == .builtInWideAngleCamera }
        guard let front = fronts.first(where: { front in
            rears.contains { rear in discovery.supportedMultiCamDeviceSets.contains { $0.contains(front) && $0.contains(rear) } }
        }), let rear = rears.first(where: { rear in
            discovery.supportedMultiCamDeviceSets.contains { $0.contains(front) && $0.contains(rear) }
        }) else { throw CaptureFailure.noPair }

        let capture = AVCaptureMultiCamSession()
        capture.beginConfiguration()
        defer { capture.commitConfiguration() }
        let frontFeed = try addCamera(front, width: 640, to: capture)
        let rearFeed = try addCamera(rear, width: 1280, to: capture)
        if capture.hardwareCost > 1 {
            try setFormat(rear, width: 640)
        }
        guard capture.hardwareCost <= 1 else { throw CaptureFailure.cost }
        frontOutput = frontFeed
        rearOutput = rearFeed
        session = capture
    }

    private func setFormat(_ device: AVCaptureDevice, width target: Int32) throws {
        let formats = device.formats.filter {
            let size = CMVideoFormatDescriptionGetDimensions($0.formatDescription)
            return $0.isMultiCamSupported && size.width <= target &&
                $0.videoSupportedFrameRateRanges.contains { $0.minFrameRate <= 30 && $0.maxFrameRate >= 30 }
        }
        guard let format = formats.max(by: {
            let a = CMVideoFormatDescriptionGetDimensions($0.formatDescription)
            let b = CMVideoFormatDescriptionGetDimensions($1.formatDescription)
            return Int(a.width)*Int(a.height) < Int(b.width)*Int(b.height)
        }) else { throw CaptureFailure.configuration }
        try device.lockForConfiguration()
        defer { device.unlockForConfiguration() }
        device.activeFormat = format
        device.activeVideoMinFrameDuration = CMTime(value: 1,timescale: 30)
        device.activeVideoMaxFrameDuration = CMTime(value: 1,timescale: 30)
    }

    private func addCamera(_ device: AVCaptureDevice, width: Int32, to capture: AVCaptureMultiCamSession) throws -> AVCaptureVideoDataOutput {
        let input = try AVCaptureDeviceInput(device: device)
        let output = AVCaptureVideoDataOutput()
        output.alwaysDiscardsLateVideoFrames = true
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
        guard capture.canAddInput(input) else { throw CaptureFailure.configuration }
        capture.addInputWithNoConnections(input)
        guard capture.canAddOutput(output) else { throw CaptureFailure.configuration }
        capture.addOutputWithNoConnections(output)
        try setFormat(device,width:width)
        guard let port = input.ports(for: .video,sourceDeviceType: device.deviceType,sourceDevicePosition: device.position).first else {
            throw CaptureFailure.configuration
        }
        let connection = AVCaptureConnection(inputPorts: [port], output: output)
        guard capture.canAddConnection(connection) else { throw CaptureFailure.configuration }
        capture.addConnection(connection)
        orient(connection)
        if connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = false
        }
        output.setSampleBufferDelegate(self,queue:queue)
        return output
    }

    private func orient(_ connection: AVCaptureConnection) {
        if connection.isVideoOrientationSupported { connection.videoOrientation = orientation }
    }

    func captureOutput(_ output: AVCaptureOutput,didOutput sampleBuffer: CMSampleBuffer,from connection: AVCaptureConnection) {
        let camera: String
        if output === frontOutput { camera = "front" }
        else if output === rearOutput { camera = "rear" }
        else { return }

        let time = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sampleBuffer))
        let minimumGap = camera == "front" ? 1.0/20 : 1.0/30
        if let previous = lastFrameTime[camera], time >= previous && time - previous < minimumGap - 0.002 { return }
        guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        lastFrameTime[camera] = time

        let image = CIImage(cvPixelBuffer: buffer)
        let maximum: CGFloat = camera == "front" ? 320 : 960
        let scale = min(1,maximum / max(image.extent.width,image.extent.height))
        let scaled = image.transformed(by: CGAffineTransform(scaleX: scale,y: scale))
        guard let jpeg = context.jpegRepresentation(of: scaled,colorSpace: colorSpace,options: [quality: 0.92]) else { return }
        let data = jpeg.base64EncodedString()
        lock.lock()
        mailbox[camera] = data
        lock.unlock()
    }
}
