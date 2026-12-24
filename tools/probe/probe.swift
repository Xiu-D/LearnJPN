import AppKit
import WebKit

// Temporary: why does YouTube refuse the songs on GitHub's Macs? Same page as VideoPlayer.swift, with other addresses and videos.
let cases: [(String, String, String)] = [
    ("control / app id", "https://io.github.xiud.learnjpn", "M7lc1UVf-VE"),
    ("gurenge / app id", "https://io.github.xiud.learnjpn", "MpYy6wwqxoo"),
    ("gurenge / github.io", "https://xiu-d.github.io", "MpYy6wwqxoo"),
    ("lemon / app id", "https://io.github.xiud.learnjpn", "SX_ViT4Ra7k"),
    ("control / github.io", "https://xiu-d.github.io", "M7lc1UVf-VE"),
]
final class Probe: NSObject, WKScriptMessageHandler, NSApplicationDelegate {
    var window: NSWindow!
    var at = -1
    var news: [String] = []
    func applicationDidFinishLaunching(_ n: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 640, height: 360), styleMask: [.titled], backing: .buffered, defer: false)
        window.makeKeyAndOrderFront(nil)
        next()
    }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        let s = "\(m.body)".replacingOccurrences(of: "\n", with: " ")
        if news.last != s { news.append(s) }
    }
    func next() {
        at += 1
        guard at < cases.count else { exit(0) }
        let (name, home, id) = cases[at]
        news = []
        let setup = WKWebViewConfiguration()
        setup.mediaTypesRequiringUserActionForPlayback = []
        setup.userContentController.add(self, name: "video")
        // What the player itself writes on its error screen.
        setup.userContentController.addUserScript(WKUserScript(source: """
        if (location.host.includes('youtube')) { webkit.messageHandlers.video.postMessage('referrer ' + document.referrer);
          setInterval(() => { const e = document.querySelector('.ytp-error-content, .ytp-error, yt-player-error-message-renderer'); if (e && e.innerText) webkit.messageHandlers.video.postMessage('SCREEN ' + e.innerText.slice(0, 300)) }, 1000) }
        """, injectionTime: .atDocumentEnd, forMainFrameOnly: false))
        let view = WKWebView(frame: window.contentView!.bounds, configuration: setup)
        window.contentView = view
        view.loadHTMLString("""
        <!DOCTYPE html><html><head><meta name="referrer" content="strict-origin-when-cross-origin"></head><body style="margin:0"><div id="spot"></div><script>
        const tell = (s) => webkit.messageHandlers.video.postMessage(s); let player
        function onYouTubeIframeAPIReady() { player = new YT.Player('spot', { videoId: '\(id)', width: 640, height: 360, playerVars: { playsinline: 1, rel: 0, origin: '\(home)' }, events: {
          onReady() { tell('ready'); player.mute(); player.playVideo(); setInterval(() => tell('state ' + player.getPlayerState() + ' at ' + Math.floor(player.getCurrentTime() || 0)), 1000) },
          onError(e) { tell('ERROR ' + e.data) } } }) }
        </script><script src="https://www.youtube.com/iframe_api"></script></body></html>
        """, baseURL: URL(string: home))
        DispatchQueue.main.asyncAfter(deadline: .now() + 14) {
            print("== \(name)")
            for s in self.news { print("   ", s) }
            fflush(stdout)
            self.next()
        }
    }
}
let app = NSApplication.shared
let probe = Probe()
app.delegate = probe
app.setActivationPolicy(.regular)
app.run()
