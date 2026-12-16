(function () {
    const DEFAULT_API_BASE = 'https://duandoimoigiaoduc.vercel.app';
    const SHARED_BACKUP_API = 'https://lihkhoahockithuat.vercel.app/api/chat';

    function isGitHubPages() {
        return /\.github\.io$/i.test(window.location.hostname);
    }

    function getChatEndpoint() {
        return isGitHubPages() ? `${DEFAULT_API_BASE}/api/chat` : '/api/chat';
    }

    function escapeHtml(str) {
        const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
        return String(str ?? '').replace(/[&<>"']/g, (m) => map[m]);
    }

    function renderMarkdown(mdText) {
        const text = String(mdText ?? '');
        if (typeof marked !== 'undefined') {
            marked.setOptions({ breaks: true, gfm: true });
            const rawHtml = marked.parse(text);
            const clean = typeof DOMPurify !== 'undefined'
                ? DOMPurify.sanitize(rawHtml, { ADD_ATTR: ['target', 'rel'] })
                : rawHtml;
            const tmp = document.createElement('div');
            tmp.innerHTML = clean;
            tmp.querySelectorAll('a[href]').forEach((a) => {
                if (/^https?:\/\//i.test(a.getAttribute('href'))) {
                    a.setAttribute('target', '_blank');
                    a.setAttribute('rel', 'noopener noreferrer');
                }
            });
            return tmp.innerHTML;
        }
        return `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
    }

    function showToast(message, variant = 'info', duration = 3000) {
        let container = document.querySelector('.toast-container');
        if (!container) {
            container = document.createElement('div');
            container.className = 'toast-container';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        toast.className = `toast ${variant}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.25s';
            setTimeout(() => toast.remove(), 260);
        }, duration);
    }

    async function copyText(text, btnEl) {
        try {
            await navigator.clipboard.writeText(text);
            showToast('Đã sao chép nội dung.', 'success', 1800);
            if (btnEl) {
                const oldText = btnEl.textContent;
                btnEl.textContent = 'Đã sao chép';
                setTimeout(() => { btnEl.textContent = oldText; }, 1600);
            }
        } catch {
            showToast('Trình duyệt không hỗ trợ sao chép tự động.', 'warn');
        }
    }

    async function fetchWithTimeout(url, options, timeoutMs = 55000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetch(url, { ...options, signal: controller.signal });
        } finally {
            clearTimeout(timer);
        }
    }

    async function callChatAPI({ message, type = 'default', history = [], context = '' }) {
        const endpoint = getChatEndpoint();
        const payload = { message, type };
        if (Array.isArray(history) && history.length) payload.history = history.slice(-8);
        if (context) payload.context = context;

        let lastErr = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
            try {
                const res = await fetchWithTimeout(
                    endpoint,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    },
                    55000
                );

                const rawText = await res.text();
                let data = null;
                try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }

                if (res.ok && data && typeof data.reply === 'string') return data;

                if (res.status === 500 && data?.error && /GEMINI_API_KEY/i.test(data.error) && endpoint !== SHARED_BACKUP_API) {
                    const backupRes = await fetchWithTimeout(
                        SHARED_BACKUP_API,
                        {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload)
                        },
                        55000
                    );
                    const backupText = await backupRes.text();
                    let backupData = null;
                    try { backupData = backupText ? JSON.parse(backupText) : null; } catch { backupData = null; }
                    if (backupRes.ok && backupData && typeof backupData.reply === 'string') return backupData;
                }

                if ([502, 503, 504].includes(res.status) && attempt < 2) {
                    await new Promise((r) => setTimeout(r, 800));
                    continue;
                }

                throw new Error(data?.error || `Hệ thống tạm thời chưa phản hồi (mã ${res.status}). Bạn thử lại sau vài giây nhé.`);
            } catch (err) {
                lastErr = err;
                if (err?.name === 'AbortError') {
                    throw new Error('Phản hồi quá lâu, bạn vui lòng gửi lại câu hỏi ngắn gọn hơn.');
                }
                if (attempt < 2) {
                    await new Promise((r) => setTimeout(r, 800));
                    continue;
                }
            }
        }
        throw lastErr || new Error('Không thể kết nối máy chủ. Bạn kiểm tra lại mạng và thử lại nhé.');
    }

    function initNavbar() {
        const toggleBtn = document.getElementById('nav-toggle');
        const navLinks = document.getElementById('nav-links');
        if (toggleBtn && navLinks) {
            toggleBtn.addEventListener('click', () => {
                const expanded = navLinks.classList.toggle('open');
                toggleBtn.setAttribute('aria-expanded', String(expanded));
            });
            document.addEventListener('click', (e) => {
                if (!navLinks.contains(e.target) && !toggleBtn.contains(e.target)) {
                    navLinks.classList.remove('open');
                    toggleBtn.setAttribute('aria-expanded', 'false');
                }
            });
        }
    }

    document.addEventListener('DOMContentLoaded', initNavbar);

    window.EduApp = {
        callChatAPI,
        renderMarkdown,
        escapeHtml,
        showToast,
        copyText
    };
})();
