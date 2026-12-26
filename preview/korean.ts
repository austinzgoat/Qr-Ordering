/** The preview takes the Korean typeface from Google Fonts instead of shipping it in 120 small files. */
const link = document.createElement("link");
link.rel = "stylesheet";
link.href = "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400..600&display=swap";
document.head.append(link);
document.documentElement.style.setProperty("--font", '"Be Vietnam Pro", "Noto Sans KR", system-ui, sans-serif');
