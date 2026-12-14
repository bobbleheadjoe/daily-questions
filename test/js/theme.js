// Switches between Obsidian's default dark and light themes: window.__theme = 'light' or 'dark'.
const light = window.__theme === 'light';
app.changeTheme?.(light ? 'moonstone' : 'obsidian');
document.body.toggleClass('theme-dark', !light);
document.body.toggleClass('theme-light', light);
await new Promise((r) => setTimeout(r, 400));
return getComputedStyle(document.body).getPropertyValue('--background-primary');
