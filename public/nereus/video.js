const poster = document.querySelector("#load-video");

poster.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

  event.preventDefault();
  const player = document.createElement("iframe");
  player.title = "NEREUS RT official demonstration";
  player.loading = "lazy";
  player.src = "https://www.youtube-nocookie.com/embed/P8Og0WxlcsQ?autoplay=1&playsinline=1";
  player.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  player.allowFullscreen = true;
  player.referrerPolicy = "strict-origin-when-cross-origin";
  poster.replaceWith(player);
  player.focus({ preventScroll: true });
});
