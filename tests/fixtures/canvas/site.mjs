// A make-believe Canvas site for the tests: Canvas's class names and page structure, a small light stylesheet of our
// own, made-up courses. site(url) -> { status, type, body } for one GET.
export const HOST = 'canvas.example.edu';
/** The same pages on a host the extension was never allowed on. */
export const PLAIN = 'plain.example.edu';
export const COURSES = [[101, 'Intro to Biology', '#BF32A4'], [102, 'World History', '#324A4D'], [103, 'Calculus II', '#E1185C'], [104, 'Creative Writing', '#0B9BE3'],
  [105, 'Economics', '#177B63'], [106, 'Data Structures', '#D97900']];

const CSS = `:root{--ic-brand-primary:#2B7ABC;--ic-link-color:#1f76b1;--ic-brand-font-color-dark:#273540;--ic-brand-button--primary-bgd:#2B7ABC;--ic-brand-button--primary-text:#fff;
--ic-brand-global-nav-bgd:#334451;--ic-brand-global-nav-logo-bgd:#702040;--ic-brand-global-nav-ic-icon-svg-fill:#fff;--ic-brand-global-nav-menu-item__text-color:#fff}
body{margin:0;background:#fff;color:var(--ic-brand-font-color-dark);font:16px/1.5 Lato,Arial,sans-serif}a{color:var(--ic-link-color)}ul{list-style:none;margin:0;padding:0}
.ic-app-header{position:fixed;left:0;top:0;bottom:0;width:84px;background:var(--ic-brand-global-nav-bgd)}.ic-app-header__logomark-container{height:85px;background:var(--ic-brand-global-nav-logo-bgd)}
.ic-app-header__menu-list-link{display:block;padding:7px 0;text-align:center;color:var(--ic-brand-global-nav-menu-item__text-color);text-decoration:none;font-size:14px}.ic-icon-svg{width:26px;height:26px;fill:var(--ic-brand-global-nav-ic-icon-svg-fill)}
.ic-app-header__menu-list-item--active .ic-app-header__menu-list-link{background:#fff;color:#273540}.menu-item__badge{background:#fff;color:#273540;padding:0 5px;transition:background-color .2s}
.ic-Layout-wrapper{margin-left:84px;padding:0 24px}.ic-Layout-columns{display:flex;gap:24px}#left-side{width:192px}#sticky-container{padding:24px 12px 72px 24px}#not_right_side{flex:1;display:flex}#content-wrapper{flex:1;padding:24px}#right-side-wrapper{width:240px}
#section-tabs a{display:block;padding:8px 0 8px 6px}#section-tabs .active{color:#273540;border-left:2px solid #273540}.nav-badge{background:#2B7ABC;color:#fff}
.btn,.Button{background:#F2F4F4;border:1px solid #C7CDD1;color:#273540;padding:8px 14px;border-radius:4px}.btn-primary{background:var(--ic-brand-button--primary-bgd);color:var(--ic-brand-button--primary-text)}
.ig-header{background:#F2F4F4;border:1px solid #C7CDD1;padding:12px;color:#273540}.ig-row{background:#fff;border:1px solid #C7CDD1;padding:12px}.ig-title{color:#273540}.ig-details{color:#6A7883;font-size:12px}
.alert{padding:12px}.alert-info{background:#E0EBF5}.alert-error{background:#FCE4E5;color:#E0061F}textarea,input,select{background:#fff;color:#273540;border:1px solid #C7CDD1}
.panel{background:#fff;border:1px solid #C7CDD1;box-shadow:0 1px 3px rgba(0,0,0,.4);padding:12px}.panel .grey{color:#6A7883}.panel .go{background:#2B7ABC;color:#fff;border:0}.hoverable:hover{background:#EEF7FF}
.toggle-on{background:#03893D;color:#fff;padding:6px}.ToDo{color:#273540}.ic-Dashboard-header__layout{position:sticky;top:0;background:rgba(255,255,255,.95);display:flex;justify-content:space-between;border-bottom:1px solid #E8EAEC}
.ic-DashboardCard__box__container{display:flex;flex-wrap:wrap;margin:-36px 0 0 -36px}.ic-DashboardCard{box-sizing:border-box;width:262px;margin:36px 0 0 36px;background:#fff;border-radius:4px;box-shadow:0 2px 5px rgba(0,0,0,.3);overflow:hidden}
.ic-DashboardCard__header{position:relative}.ic-DashboardCard__header_hero{height:146px}.ic-DashboardCard__header_content{background:#fff;padding:12px 18px 0}.ic-DashboardCard__header-title{font-size:16px;margin:0}.ic-DashboardCard__header-term{color:#6A7883}`;

const ITEMS = [['Account', ''], ['Dashboard', ''], ['Courses', ''], ['Inbox', '3']];
const page = ({ title, active, left, main, right = '' }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${CSS}</style></head>
<body class="${left ? 'with-left-side ' : ''}primary-nav-expanded"><div id="application" class="ic-app"><header id="header" class="ic-app-header"><div class="ic-app-header__logomark-container"><a href="/" class="ic-app-header__logomark">home</a></div>
<ul id="menu" class="ic-app-header__menu-list">${ITEMS.map(([n, b]) => `<li class="ic-app-header__menu-list-item${n === active ? ' ic-app-header__menu-list-item--active' : ''}"><a class="ic-app-header__menu-list-link" href="#"><div class="menu-item-icon-container"><svg class="ic-icon-svg" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg></div><div class="menu-item__text">${n}</div>${b ? `<span class="menu-item__badge">${b}</span>` : ''}</a></li>`).join('')}</ul></header>
<div id="wrapper" class="ic-Layout-wrapper"><div id="main" class="ic-Layout-columns">${left ? `<div id="left-side" class="ic-app-course-menu"><div id="sticky-container"><nav><ul id="section-tabs">${left}</ul></nav></div></div>` : ''}
<div id="not_right_side" class="ic-app-main-content"><div id="content-wrapper"><div id="content" role="main">${main}</div></div>${right ? `<div id="right-side-wrapper"><aside id="right-side">${right}</aside></div>` : ''}</div></div></div></div></body></html>`;

const card = ([id, name, color]) => `<div class="ic-DashboardCard"><div class="ic-DashboardCard__header"><div class="ic-DashboardCard__header_hero" style="background-color:${color}" aria-hidden="true"></div><a href="/courses/${id}" class="ic-DashboardCard__link"><div class="ic-DashboardCard__header_content"><h3 class="ic-DashboardCard__header-title"><span style="color:${color}">${name}</span></h3><div class="ic-DashboardCard__header-term">Fall 2026</div></div></a></div></div>`;
const dashboard = () => page({ title: 'Dashboard', active: 'Dashboard',
  main: `<div id="dashboard" class="ic-dashboard-app"><div id="dashboard_header_container" class="ic-Dashboard-header"><div class="ic-Dashboard-header__layout"><h1 class="ic-Dashboard-header__title">Dashboard</h1></div></div><div id="DashboardCard_Container"></div></div>
<script>setTimeout(function(){document.getElementById('DashboardCard_Container').innerHTML=${JSON.stringify(`<div class="ic-DashboardCard__box"><div class="ic-DashboardCard__box__container">${COURSES.map(card).join('')}</div></div>`)};
document.addEventListener('click',function(e){if(e.target.closest('.ic-DashboardCard__header_hero'))document.title='opened a course'})},60)</script>`,
  right: '<h2>To Do</h2><p class="ToDo">Lab report</p><a class="Button" href="#">View Grades</a>' });
const TABS = ['Home', 'Modules', 'Grades'].map((n) => `<li class="section"><a href="#" class="${n === 'Home' ? 'active' : ''}">${n}</a></li>`).join('');
const course = () => page({ title: 'Course', active: 'Courses', left: TABS,
  main: `<h1>Welcome</h1><div class="alert alert-info">Heads up</div><div class="alert alert-error">Could not upload</div><div class="item-group-condensed"><div class="ig-header"><span class="name">Week 1</span></div><ul class="ig-list"><li><div class="ig-row"><a class="ig-title" href="#">Reading response</a><div class="ig-details">Jan 12 | 10 pts</div></div></li></ul></div>
<div class="show-content user_content"><h2><span style="color:#000080">Read this first</span></h2><p id="reading">A little every week. <span id="mark" style="background-color:#ffff00">Due Sunday.</span></p><table style="background:#fff"><tr style="background-color:#dce6f1"><th>Week</th></tr><tr><td style="color:#c00000;background:#fce4d6">Draft</td></tr></table><div id="navy" style="background:#13294b;color:#fff">Office hours</div><p style="color:#999">Last edited in August.</p></div>
<div class="panel" id="panel">A newer panel <span class="grey">with grey text</span> <button class="go">Submit</button> <span class="toggle-on">On</span> <svg id="glyph" width="16" height="16"><path fill="#273540" d="M2 1h9v14H2z"/></svg></div><p class="hoverable" id="hoverable">a row</p>
<textarea>typed</textarea><button class="btn">Cancel</button><button class="btn btn-primary">Save</button><div id="later"></div>` });

const DAY = 864e5;
/** The planner list: two things ahead (out of order), one handed in, one ticked off, one with a link elsewhere. */
export function planner(now = Date.now()) {
  const item = (days, title, more = {}) => ({ plannable_type: 'assignment', plannable_date: new Date(now + days * DAY).toISOString(), context_name: 'Biology', html_url: '/courses/101/assignments/5', plannable: { title }, submissions: { submitted: false }, ...more });
  return [item(5, 'essay two'), item(2, 'lab report'), item(1, 'handed in', { submissions: { submitted: true } }), item(1, 'ticked off', { planner_override: { marked_complete: true } }),
    item(9, 'odd <b>link</b>', { html_url: 'https://elsewhere.example.com/x' }), item(3, 'a calendar event', { plannable_type: 'calendar_event' })];
}

export function site(url) {
  const u = new URL(url);
  if (u.pathname === '/api/v1/planner/items') return { type: 'application/json', body: 'while(1);' + JSON.stringify(planner()) };
  if (u.pathname === '/') return { body: dashboard() };
  // course 109 has the newer navigation, without the classic menu list
  if (/^\/courses\/109/.test(u.pathname)) return { body: course().replace(/<header[\s\S]*?<\/header>/, '<nav><a id="logomark" href="/">home</a><button id="courses-tray">Courses</button></nav>') };
  if (/^\/(courses\/\d+|login)/.test(u.pathname)) return { body: course() };
  return { status: 404, body: 'nothing here' };
}
