import XCTest

/// Fingers on the glass, which nothing inside the page can imitate: whatever they do, the page keeps its size.
final class TouchTest: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "io.github.xiud.learnjpn")
    var page: XCUIElement { app.webViews.firstMatch }
    var tab: XCUIElement { page.buttons["歌曲"] }
    var title: XCUICoordinate { page.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.1)) }
    var size = CGRect.zero

    override func setUp() {
        app.launch()
        XCTAssert(tab.waitForExistence(timeout: 90), "the app does not open")
        sleep(3)
        size = tab.frame
    }

    override func tearDown() {
        print("TOUCH \(name): \(tab.frame), at first \(size)")
        XCTAssertEqual(tab.frame, size, "enlarged")
        if let folder = ProcessInfo.processInfo.environment["OUT"] {
            try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/touch-\(name.filter(\.isLetter)).png"))
        }
    }

    func testTaps() { (0..<5).forEach { _ in title.doubleTap() } }
    func testApart() { page.pinch(withScale: 2.5, velocity: 3) }
    func testAppApart() { app.pinch(withScale: 2.5, velocity: 3) }
    func testApartThenTaps() {
        page.pinch(withScale: 1.2, velocity: 1)
        (0..<5).forEach { _ in title.doubleTap() }
    }
    func testAppTwoFingers() { (0..<5).forEach { _ in app.twoFingerTap() } }
    func testTwoFingers() { (0..<5).forEach { _ in tab.tap(withNumberOfTaps: 2, numberOfTouches: 2) } }
}
