import CryptoKit
import SwiftUI
import WebKit

@main
struct PulseApp: App {
    var body: some Scene {
        WindowGroup {
            PulseView()
                .background(Color(red: 12/255, green: 18/255, blue: 32/255))
        }
    }
}

private struct PulseView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> PulseController { PulseController() }
    func updateUIViewController(_ controller: PulseController, context: Context) {}
}

final class PulseController: UIViewController, WKNavigationDelegate {
    private let camera = MultiCamera()
    private var bridge: Bridge?
    private var webView: WKWebView?
    private var pageURL: URL?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 12/255, green: 18/255, blue: 32/255, alpha: 1)
        guard let page = Bundle.main.url(forResource: "Pulse", withExtension: "html") else {
            let label = UILabel(frame: view.bounds)
            label.autoresizingMask = [.flexibleWidth,.flexibleHeight]
            label.textAlignment = .center
            label.textColor = .white
            label.text = "Pulse interface was not bundled by Xcode."
            view.addSubview(label)
            return
        }
        pageURL = page

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let bridge = Bridge(camera: camera)
        self.bridge = bridge
        configuration.userContentController.addScriptMessageHandler(bridge,contentWorld: .page,name: "pulseNative")
        let webView = WKWebView(frame: .zero,configuration: configuration)
        self.webView = webView
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor)
        ])
        webView.loadFileURL(page,allowingReadAccessTo: page)
        NotificationCenter.default.addObserver(self,selector: #selector(pauseCapture),
            name: UIApplication.didEnterBackgroundNotification,object: nil)
    }

    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .allButUpsideDown }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        switch view.window?.windowScene?.interfaceOrientation {
        case .some(.landscapeLeft): camera.setOrientation(.landscapeLeft)
        case .some(.landscapeRight): camera.setOrientation(.landscapeRight)
        default: camera.setOrientation(.portrait)
        }
    }

    @objc private func pauseCapture() {
        let capture = camera
        Task { await capture.stop() }
    }

    func webView(_ webView: WKWebView,decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // Only the bundled interface may call the local camera and crypto bridge.
        let allowed = action.request.url?.isFileURL == true && action.request.url?.path == pageURL?.path
        decisionHandler(allowed ? .allow : .cancel)
    }
}

private final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    private let camera: MultiCamera
    private let opticalKey = SymmetricKey(data: Data([
        0x00,0x11,0x22,0x33,0x44,0x55,0x66,0x77,0x88,0x99,0xaa,0xbb,0xcc,0xdd,0xee,0xff
    ]))
    private let authenticatedData = Data("PulseGrid-v5-adaptive".utf8)

    init(camera: MultiCamera) { self.camera = camera }

    func userContentController(_ controller: WKUserContentController,didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?,String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              let request = message.body as? [String: Any],
              let action = request["action"] as? String else {
            replyHandler(nil,"Invalid Pulse request.")
            return
        }
        switch action {
        case "start":
            Task {
                do { try await camera.start(); replyHandler(true,nil) }
                catch { replyHandler(nil,error.localizedDescription) }
            }
        case "stop":
            Task { await camera.stop(); replyHandler(true,nil) }
        case "frames":
            replyHandler(camera.takeFrames(),nil)
        case "seal", "open":
            do { replyHandler(try opticalCrypto(request, action: action),nil) }
            catch { replyHandler(nil,"Optical frame authentication failed.") }
        default:
            replyHandler(nil,"Unknown Pulse request.")
        }
    }

    private func opticalCrypto(_ request: [String: Any],action: String) throws -> String {
        guard let body = request["data"] as? String, let data = Data(base64Encoded: body) else {
            throw CryptoKitError.incorrectParameterSize
        }
        if action == "seal" {
            guard data.count == 391 else { throw CryptoKitError.incorrectParameterSize }
            let box = try AES.GCM.seal(data,using: opticalKey,authenticating: authenticatedData)
            guard let packet = box.combined else { throw CryptoKitError.incorrectParameterSize }
            return packet.base64EncodedString()
        }
        guard data.count == 419 else { throw CryptoKitError.incorrectParameterSize }
        let box = try AES.GCM.SealedBox(combined: data)
        return try AES.GCM.open(box,using: opticalKey,authenticating: authenticatedData).base64EncodedString()
    }
}
