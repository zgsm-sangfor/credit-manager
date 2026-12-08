import Cookies from 'js-cookie';

const TOKEN_KEY = 'zgsmAdminToken';

export const getHashToken = () => {
    const url = new URL(window.location.href);
    const params = new URLSearchParams(url.search);
    const hasToken = params.get('state');

    return hasToken;
};

export const getToken = () => {
    return Cookies.get(TOKEN_KEY);
};

export const setToken = (token: string) => {
    return Cookies.set(TOKEN_KEY, token);
};

export const clearToken = () => {
    // js-cookie 的 remove 受 path/domain 匹配限制，对网关跨父域共享的
    // zgsmAdminToken（如 Domain=.sit.cmhk.com / .sangfor.com, Path=/）会静默失效。
    // 仅清理当前域与向上一级父域（如 aidc.sit.cmhk.com -> aidc.sit.cmhk.com / .sit.cmhk.com），
    // 不越级触碰更高层级父域（如 .cmhk.com）。
    const expires = 'Thu, 01 Jan 1970 00:00:00 GMT';
    const hostname = window.location.hostname;
    const pathname = window.location.pathname || '/';

    const pathSet = new Set<string>(['/', pathname]);
    const pathSegments = pathname.split('/').filter(Boolean);
    for (let i = 1; i <= pathSegments.length; i += 1) {
        pathSet.add(`/${pathSegments.slice(0, i).join('/')}`);
    }

    const isIpAddress = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':');
    const hostParts = hostname.split('.').filter(Boolean);
    const domainCandidates: string[] = [];
    if (!isIpAddress && hostParts.length >= 2) {
        domainCandidates.push(hostname);
        if (hostParts.length >= 3) {
            domainCandidates.push(hostParts.slice(1).join('.'));
        }
    }

    for (const path of pathSet) {
        document.cookie = `${TOKEN_KEY}=; expires=${expires}; max-age=0; path=${path}`;
        for (const domain of domainCandidates) {
            document.cookie = `${TOKEN_KEY}=; expires=${expires}; max-age=0; path=${path}; domain=${domain}`;
            document.cookie = `${TOKEN_KEY}=; expires=${expires}; max-age=0; path=${path}; domain=.${domain}`;
        }
    }

    // 兜底：清理前端以默认 path 写入的 cookie
    Cookies.remove(TOKEN_KEY);
};

export const cleanUrlState = () => {
    const url = new URL(window.location.href);
    const params = new URLSearchParams(url.search);

    if (params.has('state')) {
        params.delete('state');
        const newUrl =
            url.origin +
            url.pathname +
            (params.toString() ? '?' + params.toString() : '') +
            url.hash;
        history.replaceState({}, document.title, newUrl);
    }
};

export const tokenManager = {
    getHashToken,
    getToken,
    setToken,
    clearToken,
    cleanUrlState,
    validateToken: (token: string) => {
        return !!token && token.length > 0;
    },
};
