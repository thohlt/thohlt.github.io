document.getElementById("requested-path")!.textContent = location.pathname;
const words = decodeURIComponent(location.pathname).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !["blog", "html", "404"].includes(word));
if (words.length) {
  const link = document.getElementById("search-link") as HTMLAnchorElement;
  link.search = String(new URLSearchParams({ q: words.join(" ") }));
  link.textContent = `search for “${words.join(" ")}”`;
}
