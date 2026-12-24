import Capacitor

/// Cuts lines the learner pasted into words with their readings. Used by src/lib/songs-lyrics.ts.
@objc(ReadingPlugin)
class ReadingPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ReadingPlugin"
    let jsName = "Readings"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "split", returnType: CAPPluginReturnPromise)
    ]

    /// Takes { lines: [text] }. Answers { lines: [[{ text, read }]] }; the texts of a line join back to the line.
    @objc func split(_ call: CAPPluginCall) {
        let lines = call.getArray("lines", String.self) ?? []
        call.resolve(["lines": lines.map { line in tokens(of: line).map { ["text": $0.text, "read": $0.read] } }])
    }
}
