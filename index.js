import puppeteer from "puppeteer";
import { setTimeout } from "node:timers/promises";

const USERNAME = "USERNAME"; 
const PASSWORD = "PASSWORD"; 
const COMMENT_MESSAGE = "Hello from automation! 🚀"; // comment text
const SUBREDDITS = [
  "CasualConversation",
  "NewToReddit",
  "Chat",
  "NoStupidQuestions",
  "AskReddit",
];

async function run() {
  const browser = await puppeteer.launch({
    headless: false,
    defaultViewport: null,
    args: ["--start-maximized"],
  });

  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(0);
  page.setDefaultTimeout(0);

  console.log("Opening reddit login...");
  await page.goto("https://www.reddit.com/login", {
    waitUntil: "networkidle2",
  });
  await setTimeout(1500);

  // --- shadow DOM smart fill functions (from your working code) ---
  async function tryFillInFrame(frame, selector, value) {
    try {
      const filled = await frame.evaluate(
        async ({ selector, value }) => {
          function findIn(root) {
            const el = root.querySelector(selector);
            if (el) return el;
            for (const child of Array.from(root.children || [])) {
              if (child.shadowRoot) {
                const r = findIn(child.shadowRoot);
                if (r) return r;
              }
              const r2 = findIn(child);
              if (r2) return r2;
            }
            return null;
          }
          const el = findIn(document);
          if (!el) return false;
          el.focus();
          try {
            el.value = value;
          } catch {}
          const inputEvent = new Event("input", {
            bubbles: true,
            cancelable: true,
          });
          const changeEvent = new Event("change", {
            bubbles: true,
            cancelable: true,
          });
          el.dispatchEvent(inputEvent);
          el.dispatchEvent(changeEvent);
          try {
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
              window.HTMLInputElement.prototype,
              "value"
            )?.set;
            if (nativeInputValueSetter) {
              nativeInputValueSetter.call(el, value);
              el.dispatchEvent(inputEvent);
              el.dispatchEvent(changeEvent);
            }
          } catch {}
          return true;
        },
        { selector, value }
      );
      return filled;
    } catch {
      return false;
    }
  }

  async function smartFill(selector, value) {
    const mainFrame = page.mainFrame();
    let ok = await tryFillInFrame(mainFrame, selector, value);
    if (ok) return true;
    for (const f of page.frames()) {
      try {
        ok = await tryFillInFrame(f, selector, value);
        if (ok) return true;
      } catch {}
    }
    return false;
  }

  async function smartClickButton(trySelectors = []) {
    for (const f of page.frames()) {
      for (const sel of trySelectors) {
        try {
          const clicked = await f.evaluate(
            ({ sel }) => {
              const el = Array.from(document.querySelectorAll(sel)).find(
                (e) => {
                  const style = window.getComputedStyle(e);
                  return (
                    style &&
                    style.display !== "none" &&
                    style.visibility !== "hidden" &&
                    e.offsetParent !== null
                  );
                }
              );
              if (el) {
                el.scrollIntoView({
                  block: "center",
                  inline: "center",
                  behavior: "smooth",
                });
                el.click();
                return true;
              }
              return false;
            },
            { sel }
          );
          if (clicked) return true;
        } catch {}
      }
      try {
        const clickedByText = await f.evaluate(() => {
          const texts = ["Log In", "Log in", "Login"];
          const allButtons = Array.from(
            document.querySelectorAll(
              "button, input[type=button], input[type=submit], a"
            )
          );
          for (const b of allButtons) {
            const t = (b.innerText || b.value || "").trim();
            if (!t) continue;
            for (const txt of texts) {
              if (t.toLowerCase().includes(txt.toLowerCase()) && !b.disabled) {
                b.scrollIntoView({ block: "center", inline: "center" });
                b.click();
                return true;
              }
            }
          }
          return false;
        });
        if (clickedByText) return true;
      } catch {}
    }
    return false;
  }

  const usernameSel =
    'input[name="username"], input[id="login-username"], faceplate-text-input input[name="username"]';
  const passwordSel =
    'input[name="password"], input[type="password"], faceplate-text-input input[name="password"]';

  await smartFill(usernameSel, USERNAME);
  await setTimeout(500);
  await smartFill(passwordSel, PASSWORD);
  await setTimeout(500);

  const submitSelectors = [
    'button[type="submit"]',
    "button.login",
    'input[type="submit"]',
  ];
  await smartClickButton(submitSelectors);
  console.log("Waiting for login to complete...");
  await setTimeout(8000);

  // --- NEW COMMENT LOGIC ---
  for (const subreddit of SUBREDDITS) {
    console.log(`🔍 Visiting r/${subreddit}`);
    await page.goto(`https://www.reddit.com/r/${subreddit}/new/`, {
      waitUntil: "networkidle2",
    });
    await setTimeout(4000);

    // find first post
    const postLink = await page
      .$eval("a[data-click-id='body']", (a) => a.href)
      .catch(() => null);
    if (!postLink) {
      console.log(`⚠️ No posts found in r/${subreddit}`);
      continue;
    }

    await page.goto(postLink, { waitUntil: "networkidle2" });
    await setTimeout(3000);

    // click comment box
    const commentBoxSelector =
      "div[data-test-id='comment-textarea'], div[contenteditable='true']";
    const commentBoxClicked = await page
      .$eval(commentBoxSelector, (el) => {
        el.scrollIntoView();
        el.click();
        return true;
      })
      .catch(() => false);
    if (!commentBoxClicked) {
      console.log(`⚠️ Cannot click comment box in r/${subreddit}`);
      continue;
    }

    await page.keyboard.type(COMMENT_MESSAGE, { delay: 50 });

    // submit comment
    const commentButtonSelectors = [
      "button[data-testid='comment-submit-button']",
      "button[type='submit']",
    ];

    let submitted = false;
    for (const sel of commentButtonSelectors) {
      const btn = await page.$(sel);
      if (btn) {
        await btn.click();
        submitted = true;
        break;
      }
    }

    if (submitted) console.log(`✅ Comment posted in r/${subreddit}`);
    else console.log(`⚠️ Could not find submit button in r/${subreddit}`);

    await setTimeout(4000 + Math.random() * 2000); // human-like pause
  }

  console.log("Done with commenting. Browser stays open for inspection.");
  // await browser.close();
}

run().catch((err) => console.error(err));
