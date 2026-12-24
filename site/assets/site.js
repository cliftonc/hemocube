/* Copy buttons */
for (const figure of document.querySelectorAll(".code[data-copy]")) {
  const button = Object.assign(document.createElement("button"), { type: "button", className: "copy", textContent: "Copy" });
  const status = Object.assign(document.createElement("span"), { className: "sr" });
  status.setAttribute("role", "status");
  button.setAttribute("aria-label", `Copy ${figure.querySelector("figcaption span").textContent}`);
  let timer;
  button.addEventListener("click", async () => {
    const code = figure.querySelector("code");
    let copied = true;
    try { await navigator.clipboard.writeText(code.textContent); } catch { copied = false; getSelection().selectAllChildren(code); }
    button.textContent = copied ? "Copied" : "Selected";
    status.textContent = copied ? "Copied" : "Copying was blocked, so the text is selected instead.";
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = "Copy"; status.textContent = ""; }, 2000);
  });
  figure.querySelector("figcaption").append(button, status);
}

/* Mark the section being read */
const links = new Map([...document.querySelectorAll(".toc a")].map((a) => [a.hash.slice(1), a]));
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) {
    for (const a of links.values()) a.removeAttribute("aria-current");
    links.get(e.target.id)?.setAttribute("aria-current", "true");
  }
}, { rootMargin: "0px 0px -70% 0px" });
for (const h of document.querySelectorAll("main h2[id]")) seen.observe(h);
