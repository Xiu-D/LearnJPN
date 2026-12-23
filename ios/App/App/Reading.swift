import Foundation

/// How a Japanese text is read, in hiragana: 桜 gives さくら. Speech recognition answers in kanji, lessons ask for kana.
func reading(of text: String) -> String {
    let all = CFRange(location: 0, length: (text as NSString).length)
    let words = CFStringTokenizerCreate(nil, text as CFString, all, kCFStringTokenizerUnitWordBoundary, Locale(identifier: "ja") as CFLocale)
    var out = ""
    while !CFStringTokenizerAdvanceToNextToken(words).isEmpty {
        let latin = CFStringTokenizerCopyCurrentTokenAttribute(words, kCFStringTokenizerAttributeLatinTranscription) as? String
        out += latin?.applyingTransform(.latinToHiragana, reverse: false) ?? ""
    }
    return out
}
