import Foundation

/// A piece of a text, and how it is read, in hiragana. Spaces and marks have no reading.
struct Token {
    let text: String
    let read: String
}

/// Cuts a Japanese text into words, with everything between them, so that the pieces join back to the text.
func tokens(of text: String) -> [Token] {
    let whole = text as NSString
    guard whole.length > 0 else { return [] }
    let all = CFRange(location: 0, length: whole.length)
    let words = CFStringTokenizerCreate(nil, text as CFString, all, kCFStringTokenizerUnitWordBoundary, Locale(identifier: "ja") as CFLocale)
    var out: [Token] = []
    var end = 0
    func skip(_ to: Int) {
        if to > end { out.append(Token(text: whole.substring(with: NSRange(location: end, length: to - end)), read: "")) }
    }
    while !CFStringTokenizerAdvanceToNextToken(words).isEmpty {
        let range = CFStringTokenizerGetCurrentTokenRange(words)
        skip(range.location)
        let latin = CFStringTokenizerCopyCurrentTokenAttribute(words, kCFStringTokenizerAttributeLatinTranscription) as? String
        let read = latin?.applyingTransform(.latinToHiragana, reverse: false) ?? ""
        out.append(Token(text: whole.substring(with: NSRange(location: range.location, length: range.length)), read: read))
        end = range.location + range.length
    }
    skip(whole.length)
    return out
}

/// How a Japanese text is read, in hiragana: 桜 gives さくら. Speech recognition answers in kanji, lessons ask for kana.
func reading(of text: String) -> String {
    tokens(of: text).map(\.read).joined()
}
