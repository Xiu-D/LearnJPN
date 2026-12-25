import XCTest

/// Fingers on the glass, which nothing inside the page can imitate. Safari enlarges the page when the second tap of two hits
/// nothing that can be tapped, as it does while a new page is settling. Here nothing may change the size of the page.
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
            if let folder = ProcessInfo.processInfo.environment["OUT"] {
                try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/touch-\(self.name.filter(\.isLetter)).png"))
            }
            return XCTFail("enlarged")
        }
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
