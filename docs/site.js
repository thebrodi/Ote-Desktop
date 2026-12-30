const screenshot = document.querySelector("figure img");
for (const button of document.querySelectorAll(".switch button")) {
  button.onclick = () => {
    document
      .querySelector(".switch [aria-pressed=true]")
      .setAttribute("aria-pressed", "false");
    button.setAttribute("aria-pressed", "true");
    screenshot.src = "assets/" + button.textContent.trim() + ".png";
    screenshot.alt =
      button.textContent.trim() + " workspace with fictional interviews";
    document.querySelector("figcaption").textContent = button.dataset.text;
  };
}
const input = document.querySelector("aside input");
if (input) {
  const search = () => {
    let found = 0;
    for (const section of document.querySelectorAll("article section")) {
      section.hidden = !section.textContent
        .toLowerCase()
        .includes(input.value.trim().toLowerCase());
      document.querySelector('aside a[href="#' + section.id + '"]').hidden =
        section.hidden;
      if (!section.hidden) found++;
    }
    document.querySelector("#empty").hidden = found > 0;
  };
  input.oninput = search;
  window.onhashchange = () => {
    input.value = "";
    search();
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  };
}
