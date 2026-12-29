const root = new URL("./", location.href);
const fixtures = [];
const results = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const read = name => fetch(new URL(name, root)).then(response => {
  if (!response.ok) throw new Error(`Cannot read ${name}: ${response.status}`);
  return response.text();
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(condition, message) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (condition()) return;
    await sleep(100);
  }
  throw new Error(message);
}

async function fixture(html, saved = null, width = 390) {
  const frame = document.createElement("iframe");
  frame.style.cssText = `position:fixed;left:-10000px;width:${width}px;height:844px`;
  document.body.append(frame);
  fixtures.push(frame);
  const data = JSON.stringify(saved ? { "yearly-trivia-game-v1": JSON.stringify(saved) } : {})
    .replaceAll("<", "\\u003c");
  const boot = `<base href="${root.href}"><script>
    for (const key of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, key, { value: {
        data: ${data}, full: false,
        getItem(key) { return this.data[key] || null; },
        setItem(key, value) {
          if (this.full) throw new DOMException("full", "QuotaExceededError");
          this.data[key] = String(value);
        }
      }});
    }
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => query.includes("prefers-reduced-motion")
      ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
      : originalMatchMedia(query);
    window.errors = [];
    addEventListener("error", event => errors.push(event.message));
    addEventListener("unhandledrejection", event => errors.push(String(event.reason)));
  <\/script>`;
  await new Promise(resolve => {
    frame.onload = resolve;
    frame.srcdoc = html.replace("<head>", "<head>" + boot);
  });
  assert(!frame.contentWindow.errors.length, frame.contentWindow.errors.join("\n"));
  return frame;
}

async function test(name, run) {
  const start = fixtures.length;
  try {
    await run();
    for (const frame of fixtures.slice(start)) {
      assert(!frame.contentWindow.errors.length, frame.contentWindow.errors.join("\n"));
    }
    results.push({ name, passed: true });
  } catch (error) {
    results.push({ name, passed: false, error: String(error), stack: error.stack });
  } finally {
    fixtures.splice(start).forEach(frame => frame.remove());
  }
  document.querySelector("#results").textContent = JSON.stringify(results, null, 2);
}

function recordingBlob() {
  const samples = 1600, bytes = new ArrayBuffer(44 + samples * 2), view = new DataView(bytes);
  const text = (offset, value) => [...value].forEach((character, index) =>
    view.setUint8(offset + index, character.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true);
  text(8, "WAVE"); text(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, samples * 2, true);
  for (let index = 0; index < samples; index++) {
    view.setInt16(44 + index * 2, Math.sin(index * Math.PI / 10) * 1000, true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

function localRelay(html) {
  return html.replace(/<script src="relay.js\?v=3"><\/script>/, `<script>
    const SSSS_RELAY = (() => {
      class RelayClient {
        constructor(url, callbacks) {
          this.url = url; this.callbacks = callbacks; this.topics = new Set();
          this.up = false; parent.relayClients.push(this);
          setTimeout(() => { if (!this.closed) { this.up = true; callbacks.onStatus(true); } }, 10);
        }
        subscribe(topic) { this.topics.add(topic); }
        publish(topic, data) {
          if (!this.up) return false;
          for (const client of parent.relayClients) {
            if (client.up && client.url === this.url && client.topics.has(topic)) {
              setTimeout(() => { if (client.up) client.callbacks.onMessage(topic, structuredClone(data)); }, 0);
            }
          }
          return true;
        }
        close() { this.closed = true; this.up = false; }
      }
      return { RelayClient, BROKERS: ["one", "two"], SOUND_MAX_BYTES: 32768, SOUND_MAX_DURATION_MS: 2000,
        randomId: (length = 12) => Array.from(crypto.getRandomValues(new Uint8Array(length)),
          byte => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join(""),
        hostTopic: code => "h/" + code, allTopic: code => "a/" + code,
        phoneTopic: (code, phone) => "p/" + code + "/" + phone };
    })();
  <\/script>`);
}

async function run() {
  const [html, initial] = await Promise.all([read("index.html"), read("initial-state.js")]);
  const seed = new Function(initial + "; return INITIAL_STATE;")();

  await test("Older saved games preserve edited finals and defer updates until end-game", async () => {
    const saved = structuredClone(seed);
    for (const version of [2, 3, 4, 5]) delete saved[`quizQuestions2026v${version}Migrated`];
    saved.themes[0].finalClue = { clue: "My custom final", answer: "My custom answer" };
    saved.publishedQuizzesVersion = 1;
    saved.game = { activePlayer: 0, usedClues: [], skaalClues: [], buzzers: false, hostPhone: false };
    const frame = await fixture(html, saved);
    const w = frame.contentWindow, d = frame.contentDocument;
    assert(w.eval("state.themes[0].finalClue.clue") === "My custom final", "Final changed on load");
    assert(w.eval("!state.quizQuestions2026v5Migrated && !state.photoQuestionsMigrated"), "Updates ran during game");
    assert(w.eval("JSON.stringify(state.themes)") === JSON.stringify(saved.themes), "Questions changed during game");
    d.querySelector("#finish-game").click();
    d.querySelector("#end-game").click();
    d.querySelector("#confirm-end-game").click();
    assert(w.eval("!state.game && state.quizQuestions2026v5Migrated && state.photoQuestionsMigrated"), "Updates not applied");
    assert(w.eval("state.themes[0].finalClue.clue") === "My custom final", "Final changed after ending game");
  });

  await test("Legacy names, blank finals and final images are preserved", async () => {
    for (const finalClue of [
      { clue: "My final", answer: "My answer" },
      { clue: "", answer: "" },
      { clue: "", answer: "", image: "existing-image" }
    ]) {
      const saved = structuredClone(seed);
      saved.themes[0].name = "The Year That Passed";
      saved.themes[0].finalClue = finalClue;
      saved.publishedQuizzesVersion = 1;
      for (const version of [2, 3, 4, 5]) delete saved[`quizQuestions2026v${version}Migrated`];
      const frame = await fixture(html, saved);
      assert(frame.contentWindow.eval("JSON.stringify(state.themes[0].finalClue)") === JSON.stringify(finalClue), "Final overwritten");
    }
  });

  await test("Returning players receive the published quizzes once, after any running game", async () => {
    const saved = structuredClone(seed);
    saved.themes[0].categories[0].clues[0].clue = "Old question";
    saved.themes.push({ ...structuredClone(seed.themes[0]), id: "my-own-theme", name: "Mine" });
    saved.game = { activePlayer: 0, usedClues: [], skaalClues: [], buzzers: false, hostPhone: false };
    const frame = await fixture(html, saved);
    const w = frame.contentWindow, d = frame.contentDocument;
    assert(w.eval("state.themes[0].categories[0].clues[0].clue") === "Old question", "Replaced during game");
    d.querySelector("#finish-game").click();
    d.querySelector("#end-game").click();
    d.querySelector("#confirm-end-game").click();
    assert(w.eval(`PUBLISHED_QUIZZES.every(quiz => {
      const theme = state.themes.find(item => item.id === quiz.id);
      return theme.categories[0].clues[0].clue === quiz.categories[0].clues[0].clue;
    })`), "Published quizzes missing");
    assert(w.eval("state.themes.some(theme => theme.id === 'my-own-theme')"), "Own theme removed");
    const images = w.eval("state.themes.flatMap(t => t.categories.flatMap(c => c.clues.map(x => x.image).filter(Boolean)))");
    assert(images.length && images.every(image => image.startsWith("data:image/")), "Picture missing");

    const edited = JSON.parse(w.localStorage.getItem("yearly-trivia-game-v1"));
    edited.themes[0].categories[0].clues[0].clue = "Edited after update";
    const reopened = await fixture(html, edited);
    assert(reopened.contentWindow.eval("state.themes[0].categories[0].clues[0].clue") === "Edited after update",
      "Edit overwritten");
  });

  await test("A newly published quiz is added without overwriting edits to older ones", async () => {
    const saved = structuredClone(seed);
    saved.themes[0].categories[0].clues[0].clue = "My edited question";
    saved.publishedQuizzesVersion = 1;
    const frame = await fixture(html, saved), w = frame.contentWindow;
    assert(w.eval("state.themes[0].categories[0].clues[0].clue") === "My edited question", "Edit overwritten");
    assert(w.eval("state.themes.some(theme => theme.id === 'fjollerier-for-trediverne' && isThemePlayable(theme))"),
      "New quiz missing");
  });

  await test("Storage failures are visible across screens; retry saves pending edits", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    d.querySelector("#edit-themes").click();
    w.localStorage.full = true;
    const field = d.querySelector(".clue-text-input");
    field.value = "Keep my unsaved edit";
    field.dispatchEvent(new w.Event("input", { bubbles: true }));
    assert(!d.querySelector("#storage-warning").hidden, "No storage warning");
    d.querySelector("#back-setup").click();
    assert(!d.querySelector("#storage-warning").hidden, "Warning lost on screen change");
    w.localStorage.full = false;
    d.querySelector("#retry-save").click();
    assert(d.querySelector("#storage-warning").hidden, "Warning not cleared after save");
    const saved = JSON.parse(w.localStorage.getItem("yearly-trivia-game-v1"));
    assert(saved.themes[0].categories[0].clues[0].clue === field.value, "Edit not persisted");
  });

  await test("Image removal rolls back when storage is full", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    d.querySelector("#edit-themes").click();
    const wrapper = [...d.querySelectorAll(".clue-picture")].find(element => !element.querySelector(".picture-preview").hidden);
    const imageSnapshot = `JSON.stringify(state.themes.map(theme => theme.categories.map(category =>
      category.clues.map(({ image, imageAlt, imageCredit, imageSource, imageLicenseName, imageLicense }) =>
        ({ image, imageAlt, imageCredit, imageSource, imageLicenseName, imageLicense })))))`;
    const before = w.eval(imageSnapshot);
    w.localStorage.full = true;
    wrapper.querySelector(".picture-remove").click();
    assert(w.eval(imageSnapshot) === before, "Photo or credit lost");
    assert(wrapper.querySelector(".picture-status").textContent.includes("ikke gemmes"), "No image failure message");
  });

  await test("Unsynchronized buzzes work and rejected teams cannot buzz again", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval(`state.soundEnabled = false;
      SSSS_RELAY.RelayClient = class { subscribe() {} publish() { return true; } close() {} };`);
    d.querySelector("#start-game").click();
    w.eval(`state.game.buzzers = true; state.game.hostPhone = true; renderClue(0, 0);
      window.phones = [0, 1].map(teamIndex => ({ teamIndex, client: { publish() { return true; } } }));
      phones.forEach(phone => buzzer.connections.add(phone));
      handleBuzzMessage(phones[0], { type: "buzz", at: null });`);
    await sleep(450);
    assert(w.eval("buzzer.buzzedTeam") === 0, "Unsynchronized buzz ignored");
    d.querySelector("#host-wrong").click();
    await sleep(1100);
    w.eval('handleBuzzMessage(phones[0], { type: "buzz", at: null });');
    await sleep(450);
    assert(w.eval('buzzer.phase === "open" && buzzer.lockedOut.has(0)'), "Rejected team buzzed again");
    w.eval('handleBuzzMessage(phones[1], { type: "buzz", at: null });');
    await sleep(450);
    assert(w.eval("buzzer.buzzedTeam") === 1, "Other team cannot buzz");
    d.querySelector("#host-correct").click();
    await sleep(1100);
    assert(w.eval("state.players[0].score === -100 && state.players[1].score === 100"), "Scores incorrect");
    d.querySelector("#undo-score").click();
    assert(w.eval("state.players.every(player => player.score === 0)"), "Undo did not restore both teams");
  });

  await test("Mobile controls have a reserved footer and category words fit", async () => {
    for (const width of [320, 390, 760]) {
      const frame = await fixture(html, null, width), w = frame.contentWindow, d = frame.contentDocument;
      w.scrollTo(0, d.documentElement.scrollHeight);
      await sleep(50);
      const footer = d.querySelector(".corner-controls").getBoundingClientRect();
      assert(d.querySelector("#start-game").getBoundingClientRect().bottom <= footer.top, "Footer overlaps Start");
      assert(d.documentElement.scrollWidth <= w.innerWidth, "Page overflows horizontally");
      d.querySelector("#start-game").click();
      const category = d.querySelector(".category"), rect = category.getBoundingClientRect();
      const text = d.createRange();
      text.selectNodeContents(category);
      assert(text.getBoundingClientRect().height < 30, "Category word split into multiple lines");
      assert(rect.width >= 140, "Category column too narrow");
      assert(!d.querySelector("#board-scroll-hint").hidden, "Missing horizontal scroll hint");
    }
  });

  await test("Built-in quizzes have playable questions, decodable photos and portable credits", async () => {
    const frame = await fixture(html), w = frame.contentWindow;
    assert(w.eval("state.themes.every(isThemePlayable)"), "Built-in quiz is incomplete");
    const quizzes = w.eval("structuredClone(state.themes)");
    for (const quiz of quizzes) {
      assert(quiz.categories.flatMap(category => category.clues).filter(clue => clue.image)
        .every(clue => clue.imageCredit && clue.imageLicense && clue.imageSource), "Photo without credit");
      let exported;
      w.showSaveFilePicker = async () => ({ createWritable: async () => ({
        write: async data => { exported = data; }, close: async () => {}
      }) });
      await w.eval("exportQuiz")(quiz);
      const imported = await w.eval("importQuiz")(exported);
      for (let c = 0; c < quiz.categories.length; c++) {
        for (let q = 0; q < 5; q++) {
          const before = quiz.categories[c].clues[q], after = imported.categories[c].clues[q];
          for (const key of ["value", "clue", "answer", "image", "imageCredit", "imageLicense", "imageSource"]) {
            assert(before[key] === after[key], `Import changed ${key}`);
          }
        }
      }
    }
    const malformed = JSON.parse(JSON.stringify({
      format: "ssss-quiz", version: 2, quiz: quizzes[0]
    }));
    const photo = malformed.quiz.categories.flatMap(category => category.clues).find(clue => clue.image);
    photo.imageSource = "javascript:alert(1)";
    let rejected = false;
    try { w.eval("parseQuizFile")(JSON.stringify(malformed)); } catch (error) { rejected = true; }
    assert(rejected, "Unsafe photo credit accepted");
  });

  await test("Manual scoring, timeout, final wagers and undo work", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("state.soundEnabled = false");
    d.querySelector("#start-game").click();
    w.eval("state.game.skaalClues = []");
    d.querySelector(".clue-button").click();
    d.querySelector('.manual-team[data-team="0"]').click();
    d.querySelector("#reveal-answer").click();
    d.querySelector("#buzz-correct").click();
    await sleep(1100);
    assert(w.eval("state.players[0].score") === 100, "Correct answer not scored");
    d.querySelector("#undo-score").click();
    assert(w.eval("state.players[0].score") === 0, "Undo failed");
    assert(!d.querySelector(".clue-button").disabled, "Undo did not reopen tile");
    d.querySelector(".clue-button").click();
    w.eval("window.realNow = Date.now; Date.now = () => realNow() + 120000");
    await sleep(350);
    assert(!d.querySelector("#clue-timeout").hidden, "Timer did not expire");
    assert(!d.querySelector("#answer").hidden, "Timeout did not reveal answer");
    d.querySelector("#timeout-back").click();
    w.eval("Date.now = realNow; state.players[0].score = 500; state.players[1].score = -100");
    d.querySelector("#finish-game").click();
    d.querySelector("#start-final").click();
    const wager = d.querySelector('.final-wager[data-player="0"]');
    wager.value = "600";
    assert(!d.querySelector("#final-form").checkValidity(), "Excessive wager accepted");
    wager.value = "200";
    wager.dispatchEvent(new w.Event("input", { bubbles: true }));
    assert(d.querySelector('.final-wager[data-player="1"]').max === "0", "Negative score allows positive wager");
    d.querySelector("#final-form").requestSubmit();
    w.eval("Date.now = () => realNow() + 31000");
    await waitFor(() => d.querySelector("#final-timer-value").textContent === "0", "Final timer did not expire");
    d.querySelector("#final-form").requestSubmit();
    w.eval("Date.now = realNow");
    d.querySelector('.final-result[data-player="0"][data-result="correct"]').click();
    assert(d.querySelector("#calculate-final").disabled, "Final can finish before all teams judged");
    d.querySelector('.final-result[data-player="1"][data-result="wrong"]').click();
    d.querySelector("#final-form").requestSubmit();
    assert(w.eval("state.players[0].score === 700 && state.players[1].score === -100"), "Final scores incorrect");
    d.querySelector("#undo-final").click();
    assert(w.eval("state.players[0].score === 500 && state.players[1].score === -100"), "Final undo failed");
  });

  await test("Full board completes and enters final without losing scores", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("state.soundEnabled = false");
    d.querySelector("#start-game").click();
    w.eval("state.game.skaalClues = []");
    for (let index = 0; index < 25; index++) {
      d.querySelector(".clue-button:not(:disabled)").click();
      d.querySelector("#pass-clue").click();
    }
    assert(w.eval("state.game.usedClues.length") === 25, "Not all clues marked played");
    assert(!!d.querySelector("#final-form"), "Final did not start after last clue");
    assert(w.eval("state.players.every(player => player.score === 0)"), "Passing changed score");
  });

  await test("Photo upload conversion rejects wrong formats and preserves final images", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    const canvas = d.createElement("canvas");
    canvas.width = 64; canvas.height = 32;
    canvas.getContext("2d").fillRect(0, 0, 64, 32);
    const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const converted = await w.eval("prepareQuizImage")(new w.File([png], "test.png", { type: "image/png" }));
    assert(w.eval("isQuizImage")(converted), "Uploaded PNG not converted to valid JPEG");
    let rejected = false;
    try {
      await w.eval("prepareQuizImage")(new w.File(["text"], "wrong.txt", { type: "text/plain" }));
    } catch (error) { rejected = true; }
    assert(rejected, "Unsupported image format accepted");
    w.eval("state.game = { activePlayer: 0, usedClues: [], skaalClues: [], final: { phase: 'answering', entries: state.players.map(() => ({ wager: '0', result: '' })) } }");
    w.eval("getTheme().finalClue").image = converted;
    w.eval("renderFinal()");
    assert(d.querySelector(".clue-image").src === converted, "Final image not shown");
  });

  await test("Picture credits stay off playing screens and remain available separately", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("state.soundEnabled = false");
    const theme = w.eval("getTheme()");
    const ci = theme.categories.findIndex(category => category.clues.some(clue => clue.image));
    const qi = theme.categories[ci].clues.findIndex(clue => clue.image);
    const picture = theme.categories[ci].clues[qi];
    d.querySelector("#start-game").click();
    w.eval("state.game.skaalClues = []");
    w.eval("renderClue")(ci, qi);
    assert(!!d.querySelector(".clue-stage .clue-image"), "Question picture missing");
    assert(!d.querySelector(".clue-stage .image-credit"), "Question reveals picture credits");
    d.querySelector("#info-toggle").click();
    const credits = d.querySelector("#image-credits");
    assert(!credits.hidden && !credits.open, "Credits not available as a collapsed section");
    assert(credits.textContent.includes(picture.imageCredit), "Picture attribution missing");
    assert([...credits.querySelectorAll("a")].some(link => link.href === picture.imageLicense),
      "Picture license missing");
    d.querySelector("#close-info").click();
    Object.assign(theme.finalClue, w.eval("quizImageFields")(picture));
    w.eval("state.game.final = { phase: 'answering', entries: state.players.map(() => ({ wager: '0', result: '' })) }");
    w.eval("renderFinal()");
    assert(!!d.querySelector(".clue-stage .clue-image"), "Final picture missing");
    assert(!d.querySelector(".clue-stage .image-credit"), "Final reveals picture credits");
    d.querySelector("#info-toggle").click();
    assert(credits.textContent.includes("Finale"), "Final attribution missing");
    d.querySelector("#close-info").click();
    w.eval("state.game = null; renderEditor()");
    assert(!!d.querySelector(".picture-credit .image-credit"), "Editor attribution missing");
    assert(!d.querySelector(".picture-alt"), "Optional picture-description field is still shown");
    theme.categories.forEach(category => category.clues.forEach(clue => delete clue.image));
    delete theme.finalClue.image;
    w.eval("updateImageCredits()");
    assert(credits.hidden, "Empty credits section is shown");
  });

  await test("Final wagers hide the clue, lock before a persistent 30-second response period", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("state.soundEnabled = false; renderEditor()");
    const category = d.querySelector("#final-category");
    category.value = "Mærkelige rekorder";
    category.dispatchEvent(new w.Event("input", { bubbles: true }));
    const theme = w.eval("getTheme()");
    assert(theme.finalClue.category === category.value, "Final category edit not saved");
    let exported;
    w.showSaveFilePicker = async () => ({ createWritable: async () => ({
      write: async data => { exported = data; }, close: async () => {}
    }) });
    await w.eval("exportQuiz")(theme);
    assert(w.eval("parseQuizFile")(exported).finalClue.category === category.value,
      "Export/import lost final category");
    const invalid = JSON.parse(exported);
    invalid.quiz.finalClue.category = 0;
    let rejected = false;
    try { w.eval("parseQuizFile")(JSON.stringify(invalid)); } catch (error) { rejected = true; }
    assert(rejected, "Invalid final category accepted");
    const picture = theme.categories.flatMap(c => c.clues).find(q => q.image);
    Object.assign(theme.finalClue, w.eval("quizImageFields")(picture), { imageCredit: "Final-only credit" });
    w.eval("renderSetup()");
    d.querySelector("#start-game").click();
    w.eval("state.players[0].score = 500; window.testNow = Date.now(); Date.now = () => testNow; startFinal()");
    assert(d.querySelector(".clue-text").textContent === category.value, "Category not shown before wagers");
    assert(!d.querySelector(".clue-image") && !d.querySelector("#answer"), "Wager screen reveals final");
    assert(w.eval("hostAnswer") === null, "Quizmaster receives the answer before wagers");
    assert(w.eval("hostView()").question === category.value, "Quizmaster receives the clue before wagers");
    d.querySelector("#info-toggle").click();
    assert(!d.querySelector("#image-credit-list").textContent.includes("Final-only credit"),
      "Final image credit leaks before wagers lock");
    d.querySelector("#close-info").click();
    const wager = d.querySelector('.final-wager[data-player="0"]');
    wager.value = "200";
    wager.dispatchEvent(new w.Event("input", { bubbles: true }));
    const legacy = w.eval("clone(state)");
    legacy.game.final.phase = "question";
    const oldFrame = await fixture(html, legacy);
    assert(!!oldFrame.contentDocument.querySelector(".final-wager"), "Legacy wager stage was locked");
    assert(!oldFrame.contentDocument.querySelector(".clue-image"), "Legacy wager stage reveals final picture");
    d.querySelector("#final-form").requestSubmit();
    const deadline = w.eval("state.game.final.answerDeadline");
    assert(deadline - w.testNow === 30000, "Final response period is not exactly 30 seconds");
    assert(!d.querySelector(".final-wager"), "Wagers remain editable after locking");
    assert(!!d.querySelector(".clue-image") && !d.querySelector("#answer"), "Question stage not separate from answer");
    assert(w.eval("hostAnswer") === null, "Quizmaster receives answer during response time");
    assert(!d.querySelector("#show-final-answer").disabled, "Early answer reveal is unavailable");
    assert(w.eval("hostActions()").some(action => action.id === "show-final-answer"),
      "Quizmaster cannot reveal the answer early");
    w.eval("testNow += 10000; renderFinal()");
    assert(w.eval("state.game.final.answerDeadline") === deadline, "Redraw restarts final timer");
    assert(d.querySelector("#final-timer-value").textContent === "20", "Countdown did not retain elapsed time");
    d.querySelector("#info-toggle").click();
    assert(w.eval("state.game.final.remainingMs") === 20000, "Info did not pause final timer");
    w.eval("testNow += 60000");
    d.querySelector("#close-info").click();
    await waitFor(() => w.eval("state.game.final.answerDeadline") === w.testNow + 20000,
      "Info did not resume remaining final time");
    d.querySelector("#cancel-final").click();
    assert(d.querySelector("#cancel-final-dialog").open, "Final cancellation needs confirmation");
    w.eval("testNow += 60000");
    d.querySelector("#keep-final").click();
    await waitFor(() => w.eval("state.game.final.answerDeadline") === w.testNow + 20000,
      "Cancel dialog did not resume final timer");
    const saved = w.eval("clone(state)");
    const restored = await fixture(html, saved);
    restored.contentWindow.eval(`window.testNow = ${w.testNow}; Date.now = () => testNow; renderFinal()`);
    assert(restored.contentDocument.querySelector("#final-timer-value").textContent === "20",
      "Reload restarts final timer");
    assert(!restored.contentDocument.querySelector(".final-wager"), "Reload unlocks wagers");
    const scoresBefore = restored.contentWindow.eval("JSON.stringify(state.players)");
    const wagersBefore = restored.contentWindow.eval("JSON.stringify(state.game.final.entries)");
    restored.contentDocument.querySelector("#show-final-answer").click();
    assert(restored.contentWindow.eval("state.game.final.phase") === "scoring",
      "Early reveal does not advance to scoring");
    assert(!!restored.contentDocument.querySelector("#answer"), "Early reveal hides the answer");
    assert(restored.contentWindow.eval("clueTimerId") === null &&
      restored.contentWindow.eval("state.game.final.answerDeadline") === undefined &&
      restored.contentWindow.eval("state.game.final.remainingMs") === undefined,
      "Early reveal leaves the countdown running");
    assert(restored.contentWindow.eval("JSON.stringify(state.players)") === scoresBefore &&
      restored.contentWindow.eval("JSON.stringify(state.game.final.entries)") === wagersBefore,
      "Early reveal changes scores or wagers");
    w.eval("testNow = state.game.final.answerDeadline - 1; renderFinal()");
    assert(!d.querySelector("#show-final-answer").disabled, "Answer unavailable during countdown");
    w.eval("testNow += 1; renderFinal()");
    assert(!d.querySelector("#show-final-answer").disabled, "Answer unavailable after exactly 30 seconds");
    d.querySelector("#final-form").requestSubmit();
    assert(!!d.querySelector("#answer") && w.eval("hostAnswer") === theme.finalClue.answer,
      "Answer and quizmaster scoring not revealed after response time");
  });

  await test("Final countdown beeps once per last second without judging the answer", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("state.soundEnabled = false");
    d.querySelector("#start-game").click();
    w.eval("startFinal(); window.finalSounds = []; scheduleSound = name => finalSounds.push(name); window.testNow = Date.now(); Date.now = () => testNow");
    d.querySelector("#final-form").requestSubmit();
    w.eval("testNow = state.game.final.answerDeadline - 4000");
    await sleep(300);
    assert(w.finalSounds.length === 0, "Final warning sounds before the last three seconds");
    w.eval("testNow += 1000");
    await waitFor(() => w.finalSounds.length === 1, "Missing three-second beep");
    await sleep(400);
    assert(w.finalSounds.join(",") === "tick", "Countdown beep repeats within one second");
    d.querySelector("#info-toggle").click();
    w.eval("testNow += 60000");
    await sleep(300);
    assert(w.finalSounds.length === 1, "Paused countdown plays warning sounds");
    d.querySelector("#close-info").click();
    await waitFor(() => Number.isFinite(w.eval("state.game.final.answerDeadline")), "Countdown did not resume");
    await sleep(300);
    assert(w.finalSounds.length === 1, "Resume repeats the same second's beep");
    w.eval("testNow += 1000");
    await waitFor(() => w.finalSounds.length === 2, "Missing two-second beep");
    w.eval("testNow += 1000");
    await waitFor(() => w.finalSounds.length === 3, "Missing one-second beep");
    w.eval("testNow += 1000");
    await waitFor(() => d.querySelector("#final-timer-value").textContent === "0", "Final timer did not expire");
    assert(w.finalSounds.join(",") === "tick,tick,tick", "Final timeout plays answer-judging audio");
    assert(w.eval("state.game.final.phase") === "answering", "Timeout judges or reveals the answer");
  });

  await test("Large pictures leave normal and final scoring controls visible", async () => {
    for (const [width, height, repetitions] of [[1754, 1304, 3], [1366, 768, 1], [390, 844, 1]]) {
      const frame = await fixture(html, null, width), w = frame.contentWindow, d = frame.contentDocument;
      frame.style.height = `${height}px`;
      await sleep(50);
      const question = "Hvad hedder byen på billedet, som var vært for den store musikfest i 2026? ".repeat(repetitions);
      w.eval(`state.soundEnabled = false;
        const canvas = document.createElement("canvas");
        canvas.width = 800; canvas.height = 1800;
        canvas.getContext("2d").fillRect(0, 0, 800, 1800);
        const picture = canvas.toDataURL("image/jpeg", .7);
        Object.assign(getTheme().categories[0].clues[0], { clue: ${JSON.stringify(question)}, answer: "Wien", image: picture });
        Object.assign(getTheme().finalClue, { clue: "Hvad forestiller billedet?", answer: "Et billede", image: picture });`);
      d.querySelector("#start-game").click();
      w.eval("renderClue(0, 0)");
      d.querySelector(".manual-team").click();
      d.querySelector("#reveal-answer").click();
      await waitFor(() => d.querySelector(".clue-image").naturalWidth > 0 &&
        d.documentElement.scrollHeight <= height + 1, `Normal picture overflows at ${width}×${height}`);
      const image = d.querySelector(".clue-image");
      const rectangle = image.getBoundingClientRect();
      assert(rectangle.height >= 80 && Math.abs(rectangle.width / rectangle.height - 800 / 1800) < .01,
        "Picture is hidden, distorted or cropped");
      assert(d.querySelector("#buzz-wrong").getBoundingClientRect().bottom <= height,
        "Normal scoring controls require scrolling");
      if (width === 1366) {
        frame.style.height = "1304px";
        await waitFor(() => image.getBoundingClientRect().height > rectangle.height &&
          d.documentElement.scrollHeight <= 1305, "Picture does not adapt when viewport grows");
        frame.style.height = `${height}px`;
        await waitFor(() => d.documentElement.scrollHeight <= height + 1, "Resize reintroduces overflow");
      }
      w.eval("startFinal()");
      d.querySelector("#final-form").requestSubmit();
      d.querySelector("#show-final-answer").click();
      await waitFor(() => d.querySelector(".clue-image").naturalWidth > 0 &&
        d.documentElement.scrollHeight <= height + 1, `Final picture overflows at ${width}×${height}`);
      assert(d.querySelector("#calculate-final").getBoundingClientRect().bottom <= height &&
        Array.from(d.querySelectorAll(".final-result")).every(button =>
          button.getBoundingClientRect().height >= 52 && button.getBoundingClientRect().bottom <= height),
        "Final scoring controls are hidden or too small");
    }
  });

  await test("Text-only questions stay anchored through answer and scoring actions", async () => {
    for (const width of [1366, 390]) {
      const frame = await fixture(html, null, width), w = frame.contentWindow, d = frame.contentDocument;
      w.eval("state.soundEnabled = false; delete getTheme().categories[0].clues[0].image; delete getTheme().finalClue.image");
      d.querySelector("#start-game").click();
      w.eval("renderClue(0, 0)");
      const bounds = () => {
        const element = d.querySelector(".clue-text"), rectangle = element.getBoundingClientRect();
        return { top: rectangle.top, left: rectangle.left, width: rectangle.width,
          height: rectangle.height, font: w.getComputedStyle(element).fontSize };
      };
      const assertStable = (before, message) => {
        const after = bounds();
        assert(["top", "left", "width", "height"].every(key => Math.abs(after[key] - before[key]) < 1) &&
          after.font === before.font, `${message} at width ${width}`);
        assert(!d.querySelector(".clue-image-compact"), "Picture scaling applies to a text-only question");
      };
      const question = bounds();
      assert(question.top >= w.innerHeight * .18 && question.top <= w.innerHeight * .4,
        "Text-only question is not positioned toward the centre");
      d.querySelector(".manual-team").click();
      assertStable(question, "Selecting a team moves the question");
      d.querySelector("#cancel-team-answer").click();
      assertStable(question, "Cancelling a team moves the question");
      d.querySelector(".manual-team").click();
      d.querySelector("#reveal-answer").click();
      assertStable(question, "Revealing the answer moves or scales the question");
      d.querySelector("#buzz-correct").click();
      assertStable(question, "Giving points moves or scales the question");
      w.eval("startFinal()");
      d.querySelector("#final-form").requestSubmit();
      const finalQuestion = bounds();
      d.querySelector("#show-final-answer").click();
      assertStable(finalQuestion, "Revealing the final answer moves or scales the question");
      d.querySelector(".final-result").click();
      assertStable(finalQuestion, "Final scoring moves or scales the question");
    }
  });

  await test("Very long text-only questions fit without scrolling or resizing on actions", async () => {
    for (const [width, height] of [[1754, 1304], [1366, 768]]) {
      const frame = await fixture(html, null, width), w = frame.contentWindow, d = frame.contentDocument;
      frame.style.height = `${height}px`;
      await sleep(50);
      w.eval("state.soundEnabled = false; const clue = getTheme().categories[0].clues[0]; delete clue.image;" +
        "clue.clue = 'Hvilken kendt dansk begivenhed fik hele landet til at tale sammen i flere uger? '.repeat(5)");
      d.querySelector("#start-game").click();
      w.eval("renderClue(0, 0)");
      const font = w.getComputedStyle(d.querySelector(".clue-text")).fontSize;
      const assertFits = state => {
        assert(d.documentElement.scrollHeight <= height + 1, `Long question scrolls ${state} at ${width}×${height}`);
        assert(w.getComputedStyle(d.querySelector(".clue-text")).fontSize === font,
          `Long question resizes ${state} at ${width}×${height}`);
      };
      assertFits("when shown");
      d.querySelector(".manual-team").click();
      assertFits("with a team selected");
      d.querySelector("#reveal-answer").click();
      assertFits("with the answer");
      d.querySelector("#buzz-correct").click();
      assertFits("after scoring");
    }
  });

  await test("Awarded points stay on screen until the board returns", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("soundsEnabled = () => true; scheduleSound = () => {}");
    d.querySelector("#start-game").click();
    w.eval("renderClue(0, 0)");
    d.querySelector(".manual-team").click();
    d.querySelector("#reveal-answer").click();
    d.querySelector("#buzz-correct").click();
    await sleep(2600);
    assert(d.querySelector(".score-change"), "Points disappear before the team name");
    await waitFor(() => d.querySelector(".board-screen"), "Board did not return");
  });

  await test("Two phones and quizmaster exchange actions, recordings and scores", async () => {
    window.relayClients = [];
    const phoneHtml = localRelay(await read("buzz.html"));
    const [game, first, second, host] = await Promise.all([
      fixture(localRelay(html)), fixture(phoneHtml), fixture(phoneHtml), fixture(phoneHtml)
    ]);
    const w = game.contentWindow, d = game.contentDocument;
    w.eval("state.soundEnabled = false");
    d.querySelector("#use-buzzers").click();
    d.querySelector("#use-host-phone").click();
    d.querySelector("#start-game").click();
    await sleep(100);
    const code = d.querySelector("#buzz-code").textContent;
    for (const phone of [first, second, host]) {
      phone.contentDocument.querySelector("#join-code").value = code;
      phone.contentDocument.querySelector("#join-form").requestSubmit();
    }
    await waitFor(() => [first, second, host].every(phone =>
      phone.contentDocument.querySelector(".buzz-team-choice")), "Phones did not discover game");
    first.contentDocument.querySelectorAll(".buzz-team-choice")[0].click();
    second.contentDocument.querySelectorAll(".buzz-team-choice")[1].click();
    host.contentDocument.querySelector("#host-join").click();
    await waitFor(() => !host.contentDocument.querySelector("#host-view").hidden, "Quizmaster not connected");
    assert(!host.contentDocument.querySelector("#host-view").hidden, "Quizmaster not connected");
    const p = first.contentWindow;
    p.mockRecording = recordingBlob();
    Object.defineProperty(p.navigator, "mediaDevices", { value: {
      getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] })
    } });
    p.MediaRecorder = class {
      constructor() { this.state = "inactive"; this.mimeType = "audio/wav"; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable({ data: p.mockRecording });
        this.onstop();
      }
    };
    await p.eval("recordSound()");
    await p.eval("recordSound()");
    await waitFor(() => p.eval("recordingConfirmed"), "Recorded sound was not decoded and acknowledged");
    assert(p.eval("recordingConfirmed"), "Recorded sound was not decoded and acknowledged");
    assert(w.eval("buzzer.sounds.get(0).duration") > 0, "Host has no decoded recording");
    d.querySelector("#close-buzz").click();
    w.eval("state.game.skaalClues = []");
    await waitFor(() => host.contentDocument.querySelector(".host-category .host-action"), "Remote board controls missing");
    host.contentDocument.querySelector(".host-category .host-action").click();
    await waitFor(() => first.contentDocument.querySelector("#buzz-recording").classList.contains("is-compact"),
      "Recording control not compact after start");
    await waitFor(() => !first.contentDocument.querySelector("#buzz-button").disabled, "Phone buzzer did not open");
    assert(first.contentDocument.querySelector("#buzz-recording").classList.contains("is-compact"),
      "Recording control not compact after start");
    first.contentDocument.querySelector("#buzz-button").click();
    await waitFor(() => w.eval("buzzer.buzzedTeam") === 0, "First phone did not win buzz");
    assert(w.eval("buzzer.buzzedTeam") === 0, "First phone did not win buzz");
    const action = text => [...host.contentDocument.querySelectorAll(".host-action")]
      .find(button => button.textContent.toLowerCase().includes(text));
    await waitFor(() => action("forkert"), "Wrong-answer control missing");
    action("forkert").click();
    await waitFor(() => !second.contentDocument.querySelector("#buzz-button").disabled, "Other team cannot buzz");
    assert(first.contentDocument.querySelector("#buzz-button").disabled, "Wrong team not locked");
    assert(!second.contentDocument.querySelector("#buzz-button").disabled, "Other team cannot buzz");
    second.contentDocument.querySelector("#buzz-button").click();
    await waitFor(() => w.eval("buzzer.buzzedTeam") === 1, "Second phone did not win buzz");
    await waitFor(() => action("rigtigt"), "Correct-answer control missing");
    action("rigtigt").click();
    await waitFor(() => d.querySelector("#finish-game"), "Game did not return to board");
    assert(w.eval("state.players[0].score === -100 && state.players[1].score === 100"), "Remote scores incorrect");
    d.querySelector("#finish-game").click();
    d.querySelector("#end-game").click();
    d.querySelector("#confirm-end-game").click();
    await sleep(500);
    assert([first, second, host].every(phone => !phone.contentDocument.querySelector("#ended-view").hidden),
      "Phones did not receive game end");
    delete window.relayClients;
  });

  window.releaseResults = results;
  window.releaseDone = true;
}

run().catch(error => {
  document.querySelector("#results").textContent = String(error);
  window.releaseError = String(error);
  window.releaseDone = true;
  fixtures.splice(0).forEach(frame => frame.remove());
});
