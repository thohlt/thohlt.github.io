const query = new URLSearchParams(location.search).get("q") ?? "";
if (query !== "") document.documentElement.dataset.query = "";
