// Mobile nav
const navToggle = document.getElementById('navToggle');
const navMobile = document.getElementById('navMobile');
if(navToggle) navToggle.addEventListener('click',()=>navMobile.classList.toggle('open'));

// Navbar scroll
window.addEventListener('scroll',()=>{
  const nav = document.getElementById('navbar');
  if(nav) nav.style.boxShadow = window.scrollY>10 ? '0 4px 20px rgba(0,0,0,0.1)' : '';
});

// Auto hide flash
const flash = document.getElementById('flash');
if(flash) setTimeout(()=>flash.style.opacity='0',5000);
