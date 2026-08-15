from pathlib import Path
import re
import time
import urllib.request

from playwright.sync_api import sync_playwright


def main() -> None:
    screenshot = Path("E:/hytrax-GTM/.browser-smoke.png")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=["--no-proxy-server"])
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        page.on("console", lambda message: print(f"console[{message.type}]: {message.text}"))
        page.on("requestfailed", lambda request: print(f"request failed: {request.url} :: {request.failure}"))
        for attempt in range(45):
            try:
                request = urllib.request.Request("http://localhost:3000", headers={"User-Agent": "HytraxBrowserSmoke/1.0"})
                with urllib.request.urlopen(request, timeout=3) as response:
                    if response.status == 200:
                        break
            except Exception:
                if attempt == 44:
                    raise
                time.sleep(1)
        # Next dev keeps an HMR socket open, so wait for DOM readiness plus the
        # rendered heading instead of requiring networkidle to ever settle.
        page.goto("http://localhost:3000", wait_until="commit", timeout=30000)
        page.get_by_role(
            "heading", name="One website in. You only approve."
        ).wait_for()
        assert page.get_by_text("LAUNCH READINESS", exact=True).is_visible()
        page.get_by_role("button", name="Start employee ↗").click()
        page.get_by_text("Employee started. It is choosing the audience and accounts now.").wait_for(
            timeout=10000
        )
        page.get_by_role("button", name="Evidence inspector").click()
        page.get_by_label("Website URL").fill("https://example.com")
        page.get_by_role("button", name="Understand site ↗").click()
        page.wait_for_timeout(3000)
        page.get_by_text("EVIDENCE CAPTURED", exact=True).wait_for(timeout=5000)
        assert page.get_by_role("heading", name="Example Domain").is_visible()
        page.get_by_label("Candidate URLs").fill("https://example.com")
        page.get_by_label("ICP signals").fill("example")
        page.get_by_role("button", name="Research candidates ↗").click()
        page.get_by_text("1 potential matches").wait_for(timeout=10000)
        page.get_by_label("First name").fill("Riya")
        page.get_by_label("Company", exact=True).fill("Acme")
        page.get_by_label("Business email").fill("riya@acme.example")
        page.get_by_label("Your name").fill("Manoj")
        page.get_by_label("Your company", exact=True).fill("Hytrax")
        page.get_by_label("Offer").fill("We help revenue teams turn public signals into a focused pipeline.")
        page.get_by_label("Call to action").fill("Would a 15-minute review be useful?")
        page.get_by_role("button", name="Create policy-checked draft ↗").click()
        page.get_by_text("DRAFT blocked").wait_for(timeout=10000)
        page.get_by_role("button", name="Lead room").click()
        page.get_by_role("button", name="Growth reports").click()
        page.get_by_role("button", name="Connectors").click()
        page.get_by_role("button", name="Configure").first.click()
        page.get_by_label("Secret-manager reference").fill(
            "vault://hytrax/research/agent-reach"
        )
        page.get_by_role(
            "button", name="Save reference & check ↗"
        ).click()
        page.get_by_text(re.compile(r"Agent Reach: error"), exact=False).wait_for(
            timeout=10000
        )
        page.screenshot(path=str(screenshot), full_page=True)
        browser.close()
    print(f"browser smoke passed; screenshot={screenshot}")


if __name__ == "__main__":
    main()
