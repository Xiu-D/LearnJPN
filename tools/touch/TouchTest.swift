import XCTest

/// Fingers on the glass, which nothing inside the page can imitate: whatever they do, the page keeps its size.
final class TouchTest: XCTestCase {
    func testNothingIsEnlarged() {
        continueAfterFailure = true
        let app = XCUIApplication(bundleIdentifier: "io.github.xiud.learnjpn")
        app.launch()
        let page = app.webViews.firstMatch
        let tab = page.buttons["歌曲"]
        XCTAssert(tab.waitForExistence(timeout: 90), "the app does not open")
        sleep(3)
        let size = tab.frame
        let title = page.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.1))
        let hands: [(String, () -> Void)] = [
            ("two fingers tapping", { (0..<4).forEach { _ in page.tap(withNumberOfTaps: 2, numberOfTouches: 2) } }),
            ("two fingers moving apart", { page.pinch(withScale: 2.5, velocity: 3) }),
            ("two taps", { title.doubleTap() }),
            ("many taps", { (0..<4).forEach { _ in title.doubleTap() } }),
            ("two fingers moving together", { page.pinch(withScale: 0.4, velocity: -3) }),
        ]
        for (n, (name, move)) in hands.enumerated() {
            move()
            sleep(1)
            print("TOUCH \(name): \(tab.frame), at first \(size)")
            XCTAssertEqual(tab.frame, size, "enlarged by \(name)")
            if tab.frame != size || n == hands.count - 1, let folder = ProcessInfo.processInfo.environment["OUT"] {
                try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/touch-\(n + 1).png"))
            }
        }
    }
}
