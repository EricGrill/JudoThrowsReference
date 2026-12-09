// Shared page chrome for pages without the throw reference: mobile menu, footer year, print button.
const $ = (sel) => document.querySelector(sel);

const menuBtn = $("#menu-btn");
const mobileNav = $("#mobile-nav");
menuBtn?.addEventListener("click", () => {
  const open = menuBtn.getAttribute("aria-expanded") !== "true";
  menuBtn.setAttribute("aria-expanded", String(open));
  mobileNav.hidden = !open;
});

const year = $("#year");
if (year) year.textContent = String(new Date().getFullYear());

$("#print-btn")?.addEventListener("click", () => window.print());
