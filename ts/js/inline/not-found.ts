const requestedPath = document.getElementById("requested-path");
if (requestedPath) requestedPath.textContent = location.pathname;
const words = decodeURIComponent(location.pathname).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !["blog", "html", "404"].includes(word));
const searchLink = document.getElementById("search-link");
if (words.length > 0 && searchLink instanceof HTMLAnchorElement) {
  searchLink.search = String(new URLSearchParams({ q: words.join(" ") }));
  searchLink.textContent = `search for “${words.join(" ")}”`;
}
