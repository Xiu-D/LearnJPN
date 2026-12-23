// Prints how iOS reads every course word, as { "桜": "さくら" }. Built together with ios/App/App/Reading.swift.
import Foundation

let file = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
let words = try JSONSerialization.jsonObject(with: file) as! [String: [String: [[String]]]]
let spelled = words.values.flatMap(\.values).flatMap { $0 }.map { $0[1] }
let readings = Dictionary(spelled.map { ($0, reading(of: $0)) }, uniquingKeysWith: { a, _ in a })
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: readings))
