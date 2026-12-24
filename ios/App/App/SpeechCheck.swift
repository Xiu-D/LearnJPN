import Capacitor
import Speech

/// The app's page inside a native shell, with what the page cannot do by itself: Japanese speech recognition,
/// the readings of kanji, and YouTube's player.
class PageViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SpeechCheckPlugin())
        bridge?.registerPluginInstance(ReadingPlugin())
        bridge?.registerPluginInstance(VideoPlayerPlugin())
    }
}

/// Turns one short recording into what iOS thinks was said. Used by src/lib/speech.ts.
@objc(SpeechCheckPlugin)
class SpeechCheckPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SpeechCheckPlugin"
    let jsName = "SpeechCheck"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hear", returnType: CAPPluginReturnPromise)
    ]
    private lazy var recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ja-JP"))
    private var task: SFSpeechRecognitionTask?

    /// Asks for permission. Answers { ok }.
    @objc func ask(_ call: CAPPluginCall) {
        SFSpeechRecognizer.requestAuthorization { status in
            call.resolve(["ok": status == .authorized])
        }
    }

    /// Takes { wav: base64, words: hints }. Answers { heard: [{ text, reading }] }, best guess first, empty when nothing was said.
    @objc func hear(_ call: CAPPluginCall) {
        guard let wav = call.getString("wav").flatMap({ Data(base64Encoded: $0) }) else { return call.reject("No recording") }
        let words = call.getArray("words", String.self) ?? []
        DispatchQueue.main.async {
            guard let recognizer = self.recognizer else { return call.reject("No Japanese recognizer") }
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).wav")
            do {
                try wav.write(to: file)
            } catch {
                return call.reject("Cannot keep the recording: \(error.localizedDescription)")
            }
            self.recognize(file, words, recognizer, onDevice: recognizer.supportsOnDeviceRecognition) { result in
                try? FileManager.default.removeItem(at: file)
                switch result {
                case .success(let heard): call.resolve(["heard": heard.map { ["text": $0, "reading": reading(of: $0)] }])
                case .failure(let error): call.reject(error.localizedDescription, "\((error as NSError).domain) \((error as NSError).code)")
                }
            }
        }
    }

    /// Tries on the phone first, so the recording stays there when the phone can do it, then Apple's servers.
    private func recognize(_ file: URL, _ words: [String], _ recognizer: SFSpeechRecognizer, onDevice: Bool, done: @escaping (Result<[String], Error>) -> Void) {
        let request = SFSpeechURLRecognitionRequest(url: file)
        request.shouldReportPartialResults = false
        request.requiresOnDeviceRecognition = onDevice
        request.contextualStrings = words
        request.taskHint = .search
        var open = true
        let finish = { (result: Result<[String], Error>) in
            guard open else { return }
            open = false
            self.task = nil
            if case .failure = result, onDevice {
                self.recognize(file, words, recognizer, onDevice: false, done: done)
            } else {
                done(result)
            }
        }
        task?.cancel()
        let current = recognizer.recognitionTask(with: request) { result, error in
            if let result, result.isFinal {
                finish(.success(result.transcriptions.map(\.formattedString).filter { !$0.isEmpty }))
            } else if let error {
                // 1110: no speech in the recording.
                finish((error as NSError).code == 1110 ? .success([]) : .failure(error))
            }
        }
        task = current
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
            guard open else { return }
            current.cancel()
            finish(.failure(URLError(.timedOut)))
        }
    }
}
