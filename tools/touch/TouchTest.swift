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
            sleep(1)
            print("TOUCH \(self.name) \(n): \(button.frame), at first \(size)")
            guard button.frame != size else { continue }
            if let folder = ProcessInfo.processInfo.environment["OUT"] {
                try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/touch-\(self.name.filter(\.isLetter)).png"))
            }
            return XCTFail("enlarged")
        }
    }

    func testTwoFingersApart() { keeps("歌曲", times: 1) { page.pinch(withScale: 2.5, velocity: 3) } }
    func testTwoTapsBesideEverything() { keeps("歌曲") { page.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.42)).doubleTap() } }
    func testTwoTapsOnButtons() {
        page.buttons["開始認識"].doubleTap()
        keeps("離開", times: 5) { page.buttons["繼續"].doubleTap() }
    }
    func testTwoTapsIntoALesson() {
        keeps("歌曲") {
            page.buttons["開始認識"].doubleTap()
            page.buttons["離開"].tap()
        }
    }
}
