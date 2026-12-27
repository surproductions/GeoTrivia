import SwiftUI
import UniformTypeIdentifiers
import WebKit

@main
struct GeoTriviaApp: App {
    var body: some Scene {
        WindowGroup {
            GameView()
                .ignoresSafeArea()
                .background(Color("Sea").ignoresSafeArea())
        }
    }
}

/// Shows the game in `web/`, which is bundled with the app, so everything works offline.
struct GameView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        // A fixed origin (rather than file://) keeps saved best times across app updates.
        config.setURLSchemeHandler(BundleFiles(), forURLScheme: "geotrivia")
        config.userContentController.add(context.coordinator, name: "haptic")
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = false
        view.backgroundColor = UIColor(named: "Sea")
        view.scrollView.backgroundColor = UIColor(named: "Sea")
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.isScrollEnabled = false
        view.navigationDelegate = context.coordinator
        #if DEBUG
        NSLog("GeoTrivia: starting")
        #endif
        view.load(URLRequest(url: URL(string: "geotrivia://app/index.html")!))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        private let feedback = UINotificationFeedbackGenerator()

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            feedback.notificationOccurred(message.body as? String == "right" ? .success : .error)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            #if DEBUG // the build workflow waits for this line before publishing
            let check = "localStorage.launches = 1 + +(localStorage.launches || 0); document.querySelectorAll('#preview path.c').length + ', launches saved: ' + localStorage.launches"
            webView.evaluateJavaScript(check) { result, error in
                NSLog("GeoTrivia: loaded, countries drawn: \(result ?? "none") \(error.map { "\($0)" } ?? "")")
            }
            #endif
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            NSLog("GeoTrivia: failed \(error)")
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            NSLog("GeoTrivia: failed \(error)")
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    }
}

final class BundleFiles: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        #if DEBUG
        NSLog("GeoTrivia: request \(url.path)")
        #endif
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let type = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": type.hasPrefix("text/") ? type + "; charset=utf-8" : type,
                       "Content-Length": String(data.count), "Access-Control-Allow-Origin": "*"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
