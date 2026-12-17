"""Local-only app hosting; video frames never pass through this server."""
from pathlib import Path
import sys, socket, ssl, threading, http.server, datetime, ipaddress, json, argparse
ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'python-libs'))
from cryptography import x509
from cryptography.x509.oid import NameOID, ExtendedKeyUsageOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa

def certificates(ip):
    private = ROOT / '.private'
    private.mkdir(exist_ok=True)
    now = datetime.datetime.now(datetime.timezone.utc)
    keyfile, certfile = private/'root.key', private/'root.pem'
    if keyfile.exists():
        key = serialization.load_pem_private_key(keyfile.read_bytes(), None)
        ca = x509.load_pem_x509_certificate(certfile.read_bytes())
    else:
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Pulse Local Development Root')])
        ca = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
              .serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(days=1))
              .not_valid_after(now+datetime.timedelta(days=3650)).add_extension(x509.BasicConstraints(ca=True,path_length=0), True)
              .add_extension(x509.KeyUsage(False,False,False,False,False,True,True,False,False),True).sign(key,hashes.SHA256()))
        keyfile.write_bytes(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
        certfile.write_bytes(ca.public_bytes(serialization.Encoding.PEM))
    leafkey=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    leaf=(x509.CertificateBuilder().subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'Pulse Local Server')]))
          .issuer_name(ca.subject).public_key(leafkey.public_key()).serial_number(x509.random_serial_number())
          .not_valid_before(now-datetime.timedelta(days=1)).not_valid_after(now+datetime.timedelta(days=90))
          .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(ip)),x509.IPAddress(ipaddress.ip_address('127.0.0.1')),x509.DNSName('localhost')]),False)
          .add_extension(x509.BasicConstraints(ca=False,path_length=None),True)
          .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]),False).sign(key,hashes.SHA256()))
    (private/'server.key').write_bytes(leafkey.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    (private/'server.pem').write_bytes(leaf.public_bytes(serialization.Encoding.PEM))
    return private,ca.public_bytes(serialization.Encoding.DER)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--ip');args=parser.parse_args()
    if args.ip: ip=str(ipaddress.ip_address(args.ip))
    else:
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
            s.connect(('8.8.8.8',80));ip=s.getsockname()[0]
    private,rootcert=certificates(ip)
    allowed={'/sender.html','/receiver.html','/setup.html','/app.css','/sender.js','/receiver.js','/codec.js','/pairing.js','/sender-pairing.js','/vendor/qrcode.js','/vendor/jsQR.js'}
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            path=self.path.split('?')[0]
            mime='text/html; charset=utf-8'
            if path=='/': path='/sender.html'
            if path=='/config.json':
                data=json.dumps({'ip':ip,'receiver':f'https://{ip}:8443/receiver.html','setup':f'http://{ip}:8080/setup.html'}).encode();mime='application/json'
            elif path=='/pulse-root.cer': data=rootcert;mime='application/x-x509-ca-cert'
            elif path in allowed:
                data=(ROOT/path.lstrip('/')).read_bytes()
                if path.endswith('.js'): mime='text/javascript'
                if path.endswith('.css'): mime='text/css'
            else: self.send_error(404);return
            self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
    plain_server=http.server.ThreadingHTTPServer(('0.0.0.0',8080),Handler)
    https=http.server.ThreadingHTTPServer(('0.0.0.0',8443),Handler)
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(private/'server.pem',private/'server.key');https.socket=context.wrap_socket(https.socket,server_side=True)
    threading.Thread(target=plain_server.serve_forever,daemon=True).start()
    print(f'Desktop: http://localhost:8080/sender.html\nPhone setup (same Wi-Fi): http://{ip}:8080/setup.html\nPhone receiver: https://{ip}:8443/receiver.html\nCtrl+C stops the servers.',flush=True)
    try: https.serve_forever()
    except KeyboardInterrupt: pass
    finally: plain_server.shutdown();https.server_close();plain_server.server_close()
if __name__=='__main__': main()
