import XCTest

let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")

/// Switches the daily reminder on, and answers what iOS then asks.
func turnReminderOn(_ page: XCUIElement, answer: [String]) {
    page.buttons.matching(NSPredicate(format: "label BEGINSWITH '複習'")).firstMatch.tap()
    let text = page.staticTexts["每天提醒我複習"]
    XCTAssert(text.waitForExistence(timeout: 10), "no reminder in the review tab")
    sleep(1)
    text.tap()
    let button = board.buttons.matching(NSPredicate(format: "label IN %@", answer)).firstMatch
    XCTAssert(button.waitForExistence(timeout: 20), "iOS does not ask: \(board.buttons.allElementsBoundByIndex.map(\.label))")
    button.tap()
}

func picture(_ name: String) {
    guard let folder = ProcessInfo.processInfo.environment["OUT"] else { return }
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/\(name).png"))
}

/// The daily reminder as iOS delivers it to a phone whose app is closed. tools/ios_simulator.sh has saved two cards that are due
/// and a time a few minutes ahead.
final class RemindTest: XCTestCase {
    func testReminderOpensReview() {
        let app = XCUIApplication(bundleIdentifier: "io.github.xiud.learnjpn")
        let page = app.webViews.firstMatch
        app.launch()
        XCTAssert(page.buttons["開始認識"].waitForExistence(timeout: 90), "the app does not open")
        sleep(2)
        turnReminderOn(page, answer: ["Allow", "允許"])
        XCTAssert(page.staticTexts["提醒時間"].waitForExistence(timeout: 10), "allowed, and still off")
        // It plans two seconds after a change.
        sleep(5)
        picture("remind-on")
        app.terminate()
        let note = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS '今天有 2 題要複習'")).firstMatch
        XCTAssert(note.waitForExistence(timeout: 450), "no reminder came")
        print("TOUCH reminder: \(note.label)")
        picture("remind-note")
        note.tap()
        XCTAssert(page.staticTexts["每天提醒我複習"].waitForExistence(timeout: 60), "the reminder does not open the review tab")
        sleep(1)
        picture("remind-opened")
    }
}

/// Fingers on the glass, which nothing inside the page can imitate. Safari enlarges the page when two quick taps hit something
/// that is no button, such as the card with the letter. Here nothing may change the size of the page.
final class TouchTest: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "io.github.xiud.learnjpn")
    var page: XCUIElement { app.webViews.firstMatch }

    override func setUp() {
        app.launch()
        XCTAssert(page.buttons["開始認識"].waitForExistence(timeout: 90), "the app does not open")
        sleep(3)
    }

    func keeps(_ name: String, times: Int = 3, _ move: () -> Void) {
        let button = page.buttons[name]
        XCTAssert(button.waitForExistence(timeout: 10), "no \(name)")
        sleep(1)
        let size = button.frame
        for n in 1...times {
            move()
            usleep(700_000)
            print("TOUCH \(self.name) \(n): \(button.frame), at first \(size)")
            guard button.frame != size else { continue }
            picture("touch-\(self.name.filter(\.isLetter))")
            return XCTFail("enlarged")
        }
    }

    /// Without leave to remind, the way to iOS's settings.
    func testReminderRefused() {
        turnReminderOn(page, answer: ["Don’t Allow", "Don't Allow", "不允許"])
        let link = page.links.firstMatch
        XCTAssert(link.waitForExistence(timeout: 10), "says nothing when refused")
        sleep(1)
        picture("remind-refused")
        link.tap()
        let there = XCUIApplication(bundleIdentifier: "com.apple.Preferences").wait(for: .runningForeground, timeout: 20)
        picture("remind-settings")
        XCTAssert(there, "does not lead to the settings")
    }

    func testTwoFingersApart() { keeps("歌曲", times: 1) { page.pinch(withScale: 2.5, velocity: 3) } }

    /// Two quick taps all over a lesson: on buttons, on letters, on nothing, and while the next page comes up.
    func testTwoTapsEverywhere() {
        page.buttons["開始認識"].doubleTap()
        let places = stride(from: 0.92, to: 0.2, by: -0.09).flatMap { y in [0.75, 0.5, 0.25].map { CGVector(dx: $0, dy: y) } }
        var at = 0
        keeps("離開", times: places.count) {
            page.coordinate(withNormalizedOffset: places[at]).doubleTap()
            at += 1
        }
    }
}
