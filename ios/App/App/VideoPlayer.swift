import Capacitor
import UIKit
import WebKit

/// Puts a song's official video over the page, in YouTube's own player. Used by src/lib/video.ts.
@objc(VideoPlayerPlugin)
class VideoPlayerPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "VideoPlayerPlugin"
    let jsName = "VideoPlayer"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "place", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "run", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]
    private var screen: VideoScreen?

    /// Takes { x, y, width, height, id, turn } in the page's own measure, which is points. From then on listeners of "video" get
    /// { ready }, { error } or { state, time, rate, length }, each with this `turn`.
    @objc func open(_ call: CAPPluginCall) {
        let turn = call.getInt("turn") ?? 0
        let frame = Self.frame(call)
        // The id goes into a web page, so it has to look like one.
        guard let id = call.getString("id"), id.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil else {
            return call.reject("Not a video")
        }
        DispatchQueue.main.async {
            guard let page = self.webView else { return call.reject("No page") }
            self.screen?.close()
            let screen = VideoScreen(frame: frame, id: id) { [weak self] news in
                self?.notifyListeners("video", data: news.merging(["turn": turn]) { _, mine in mine })
            }
            page.addSubview(screen.view)
            self.screen = screen
            call.resolve()
        }
    }

    /// Takes { x, y, width, height }.
    @objc func place(_ call: CAPPluginCall) {
        let frame = Self.frame(call)
        DispatchQueue.main.async {
            self.screen?.view.frame = frame
            call.resolve()
        }
    }

    /// Takes { what: "play" | "pause" | "seek" | "rate", value }.
    @objc func run(_ call: CAPPluginCall) {
        let value = call.getDouble("value") ?? 0
        guard let what = call.getString("what"), ["play", "pause", "seek", "rate"].contains(what), value.isFinite else {
            return call.reject("Unknown order")
        }
        DispatchQueue.main.async {
            self.screen?.run(what, value)
            call.resolve()
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.screen?.close()
            self.screen = nil
            call.resolve()
        }
    }

    private static func frame(_ call: CAPPluginCall) -> CGRect {
        CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("width") ?? 0, height: call.getDouble("height") ?? 0)
    }
}

/// One web view with one video. YouTube refuses pages that cannot say where they are (error 153), and the app's own page at
/// capacitor://localhost cannot. This one is loaded as if from an https address named after the app, as YouTube asks of apps.
@MainActor
final class VideoScreen: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    let view: WKWebView
    private let tell: ([String: Any]) -> Void
    private static let home = "https://io.github.xiud.learnjpn"

    init(frame: CGRect, id: String, tell: @escaping ([String: Any]) -> Void) {
        let setup = WKWebViewConfiguration()
        setup.allowsInlineMediaPlayback = true
        setup.mediaTypesRequiringUserActionForPlayback = []
        view = WKWebView(frame: frame, configuration: setup)
        self.tell = tell
        super.init()
        view.isOpaque = false
        view.backgroundColor = .black
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.navigationDelegate = self
        view.uiDelegate = self
        view.configuration.userContentController.add(self, name: "video")
        // YouTube does not allow playing on in the background.
        NotificationCenter.default.addObserver(self, selector: #selector(pause), name: UIApplication.didEnterBackgroundNotification, object: nil)
        view.loadHTMLString(Self.page(id), baseURL: URL(string: Self.home))
    }

    func run(_ what: String, _ value: Double) {
        view.evaluateJavaScript("run('\(what)', \(value))", completionHandler: nil)
    }

    @objc private func pause() {
        run("pause", 0)
    }

    /// Without this the web view and this object keep each other alive, and the song plays on.
    func close() {
        NotificationCenter.default.removeObserver(self)
        view.configuration.userContentController.removeScriptMessageHandler(forName: "video")
        view.navigationDelegate = nil
        view.uiDelegate = nil
        view.loadHTMLString("", baseURL: nil)
        view.removeFromSuperview()
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if let news = message.body as? [String: Any] { tell(news) }
    }

    /// Links on the player, such as its logo and title, open in YouTube or Safari.
    @objc(webView:decidePolicyForNavigationAction:decisionHandler:)
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard action.targetFrame?.isMainFrame == true, let url = action.request.url, url.scheme == "https", !url.absoluteString.hasPrefix(Self.home) else {
            return decisionHandler(.allow)
        }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    @objc(webView:createWebViewWithConfiguration:forNavigationAction:windowFeatures:)
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
        return nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        tell(["error": 5])
    }

    /// The same calls and numbers as in src/lib/video.ts. Error 0 is ours: the player did not load.
    private static func page(_ id: String) -> String {
        """
        <!DOCTYPE html>
        <html>
        <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no">
        <meta name="referrer" content="strict-origin-when-cross-origin">
        <style>
        html, body { margin: 0; height: 100%; background: #000; overflow: hidden }
        #spot { display: block; width: 100%; height: 100%; border: 0 }
        </style>
        </head>
        <body>
        <div id="spot"></div>
        <script>
        const tell = (news) => webkit.messageHandlers.video.postMessage(news)
        let player
        function onYouTubeIframeAPIReady() {
          player = new YT.Player('spot', {
            videoId: '\(id)', width: '100%', height: '100%',
            playerVars: { playsinline: 1, rel: 0, hl: 'zh-TW', origin: '\(home)' },
            events: {
              onReady() {
                tell({ ready: true })
                setInterval(() => tell({ state: player.getPlayerState(), time: player.getCurrentTime() || 0, rate: player.getPlaybackRate() || 1, length: player.getDuration() || 0 }), 250)
              },
              onError(e) { tell({ error: e.data }) }
            }
          })
        }
        function run(what, value) {
          if (!player || !player.playVideo) return
          if (what === 'play') player.playVideo()
          if (what === 'pause') player.pauseVideo()
          if (what === 'seek') player.seekTo(value, true)
          if (what === 'rate') player.setPlaybackRate(value)
        }
        </script>
        <script src="https://www.youtube.com/iframe_api" onerror="tell({ error: 0 })"></script>
        </body>
        </html>
        """
    }
}
