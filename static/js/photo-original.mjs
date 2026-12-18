// Full-resolution viewer: /photography/original/?photo=DSC00079 shows the
// camera JPG from Git LFS, scaled to fit, with a click toggling the full size.
// The large WebP (usually cached from the lightbox) shows while it loads.
const { originals, large, gallery, photos } = JSON.parse(document.getElementById("photos").textContent);
const status = document.querySelector("[role=status]");
// Created here: an <img> needs a src, and the src is only known from the URL.
const image = document.createElement("img");

const id = new URLSearchParams(location.search).get("photo");
const caption = Object.hasOwn(photos, id) ? photos[id] : null;

if (!caption) {
  status.innerHTML = `Photo not found. See the <a href="${gallery}">gallery</a>.`;
} else {
  document.title = `${caption} (original) - ${document.title.split(" - ").pop()}`;
  image.alt = caption;
  image.src = `${large}/${id}.WEBP`;
  status.before(image);
  status.textContent = "Loading the original…";

  const original = new Image();
  original.src = `${originals}${id}.JPG`;
  original
    .decode()
    .then(() => {
      image.src = original.src;
      status.textContent = "";
    })
    .catch(() => {
      status.innerHTML = `The original could not be loaded. <a href="${original.src}">Open the file</a>.`;
    });

  image.addEventListener("click", (event) => {
    if (!image.classList.contains("full")) {
      // Keep the clicked point under the pointer when zooming in.
      const { left, top, width, height } = image.getBoundingClientRect();
      const x = (event.clientX - left) / width;
      const y = (event.clientY - top) / height;
      image.classList.add("full");
      scrollTo(x * image.offsetWidth - event.clientX, y * image.offsetHeight - event.clientY);
    } else {
      image.classList.remove("full");
    }
  });
}
