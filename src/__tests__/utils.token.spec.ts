import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    getHashToken,
    getToken,
    setToken,
    clearToken,
    cleanUrlState,
    tokenManager,
} from '@/utils/token';

// Mock js-cookie
vi.mock('js-cookie', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        remove: vi.fn(),
    },
}));

import Cookies from 'js-cookie';

describe('token utils', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getHashToken', () => {
        it('should return state parameter from URL', () => {
            // Mock window.location using Object.defineProperty
            const originalHref = window.location.href;
            Object.defineProperty(window, 'location', {
                value: { href: 'https://example.com?state=test-token-123' },
                writable: true,
            });

            const result = getHashToken();

            expect(result).toBe('test-token-123');

            // Restore original location
            Object.defineProperty(window, 'location', {
                value: { href: originalHref },
                writable: true,
            });
        });

        it('should return null when state parameter is not present', () => {
            Object.defineProperty(window, 'location', {
                value: { href: 'https://example.com?other=value' },
                writable: true,
            });

            const result = getHashToken();

            expect(result).toBeNull();
        });
    });

    describe('getToken', () => {
        it('should get token from cookies', () => {
            const mockToken = 'mock-token-123';
            (Cookies.get as ReturnType<typeof vi.fn>).mockReturnValue(mockToken);

            const result = getToken();

            expect(Cookies.get).toHaveBeenCalledWith('zgsmAdminToken');
            expect(result).toBe(mockToken);
        });

        it('should return undefined when token does not exist', () => {
            (Cookies.get as ReturnType<typeof vi.fn>).mockReturnValue(undefined);

            const result = getToken();

            expect(result).toBeUndefined();
        });
    });

    describe('setToken', () => {
        it('should set token in cookies', () => {
            const token = 'new-token-456';

            setToken(token);

            expect(Cookies.set).toHaveBeenCalledWith('zgsmAdminToken', token);
        });
    });

    describe('clearToken', () => {
        it('should expire zgsmAdminToken cookie via document.cookie', () => {
            // 模拟父域共享场景下的页面地址
            Object.defineProperty(window, 'location', {
                value: {
                    hostname: 'zgsm.sangfor.com',
                    pathname: '/credit/manager/',
                    href: 'https://zgsm.sangfor.com/credit/manager/',
                    origin: 'https://zgsm.sangfor.com',
                    search: '',
                    hash: '',
                },
                writable: true,
            });

            const setCookieSpy = vi.spyOn(document, 'cookie', 'set');

            clearToken();

            expect(setCookieSpy).toHaveBeenCalled();
            const writes = setCookieSpy.mock.calls.map((call) => String(call[0]));
            const expiredWrites = writes.filter(
                (w) => w.includes('zgsmAdminToken=') && w.includes('expires='),
            );
            expect(expiredWrites.length).toBeGreaterThan(0);
            // 应包含根路径与当前路径的过期写入
            expect(expiredWrites.some((w) => w.includes('path=/') && !w.includes('domain='))).toBe(
                true,
            );
            // 跨父域共享场景下应带父域 domain
            expect(expiredWrites.some((w) => w.includes('domain=sangfor.com'))).toBe(true);

            // 兜底调用 js-cookie 清理
            expect(Cookies.remove).toHaveBeenCalledWith('zgsmAdminToken');

            setCookieSpy.mockRestore();
        });

        it('should clear only current domain and immediate parent domain (e.g. aidc.sit.cmhk.com)', () => {
            Object.defineProperty(window, 'location', {
                value: {
                    hostname: 'aidc.sit.cmhk.com',
                    pathname: '/credit/manager/credits',
                    href: 'https://aidc.sit.cmhk.com/credit/manager/credits',
                    origin: 'https://aidc.sit.cmhk.com',
                    search: '',
                    hash: '',
                },
                writable: true,
            });

            const setCookieSpy = vi.spyOn(document, 'cookie', 'set');

            clearToken();

            const writes = setCookieSpy.mock.calls.map((call) => String(call[0]));
            expect(writes.some((w) => w.includes('path=/; domain=aidc.sit.cmhk.com'))).toBe(true);
            expect(writes.some((w) => w.includes('path=/; domain=.aidc.sit.cmhk.com'))).toBe(true);
            expect(writes.some((w) => w.includes('path=/; domain=sit.cmhk.com'))).toBe(true);
            expect(writes.some((w) => w.includes('path=/; domain=.sit.cmhk.com'))).toBe(true);
            expect(writes.some((w) => w.includes('path=/credit; domain=.sit.cmhk.com'))).toBe(true);
            expect(
                writes.some((w) => w.includes('path=/credit/manager; domain=.sit.cmhk.com')),
            ).toBe(true);
            // 不越级清理更高层父域（.cmhk.com / cmhk.com）
            expect(
                writes.some((w) => w.includes('domain=cmhk.com') || w.includes('domain=.cmhk.com')),
            ).toBe(false);

            setCookieSpy.mockRestore();
        });

        it('should skip invalid domain suffixes for IP addresses', () => {
            Object.defineProperty(window, 'location', {
                value: {
                    hostname: '127.0.0.1',
                    pathname: '/credit/manager/',
                    href: 'http://127.0.0.1/credit/manager/',
                    origin: 'http://127.0.0.1',
                    search: '',
                    hash: '',
                },
                writable: true,
            });

            const setCookieSpy = vi.spyOn(document, 'cookie', 'set');

            clearToken();

            const writes = setCookieSpy.mock.calls.map((call) => String(call[0]));
            expect(writes.some((w) => w.includes('path=/') && !w.includes('domain='))).toBe(true);
            expect(writes.some((w) => w.includes('domain='))).toBe(false);

            setCookieSpy.mockRestore();
        });
    });

    describe('cleanUrlState', () => {
        it('should remove state parameter from URL', () => {
            const replaceStateMock = vi.fn();

            Object.defineProperty(window, 'location', {
                value: {
                    href: 'https://example.com?state=test&other=value',
                    origin: 'https://example.com',
                    pathname: '/',
                    search: '?state=test&other=value',
                    hash: '',
                },
                writable: true,
            });

            Object.defineProperty(window, 'history', {
                value: {
                    replaceState: replaceStateMock,
                },
                writable: true,
            });

            cleanUrlState();

            expect(replaceStateMock).toHaveBeenCalled();
        });

        it('should not modify URL when state parameter is not present', () => {
            const replaceStateMock = vi.fn();

            Object.defineProperty(window, 'location', {
                value: {
                    href: 'https://example.com?other=value',
                    origin: 'https://example.com',
                    pathname: '/',
                    search: '?other=value',
                    hash: '',
                },
                writable: true,
            });

            Object.defineProperty(window, 'history', {
                value: {
                    replaceState: replaceStateMock,
                },
                writable: true,
            });

            cleanUrlState();

            expect(replaceStateMock).not.toHaveBeenCalled();
        });
    });

    describe('tokenManager', () => {
        describe('validateToken', () => {
            it('should return true for non-empty string token', () => {
                expect(tokenManager.validateToken('valid-token')).toBe(true);
            });

            it('should return false for empty string', () => {
                expect(tokenManager.validateToken('')).toBe(false);
            });

            it('should return false for null', () => {
                expect(tokenManager.validateToken(null as unknown as string)).toBe(false);
            });

            it('should return false for undefined', () => {
                expect(tokenManager.validateToken(undefined as unknown as string)).toBe(false);
            });
        });
    });
});
