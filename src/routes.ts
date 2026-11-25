import { REDIRECT_AFTER_OAUTH } from "./config";

export const routes = {
    private: [
        REDIRECT_AFTER_OAUTH,
    ],
    public: [
        `/u`,
    ],
    shared: [] as string[],
};

// Check if pathname equals route OR starts with route + "/"
const checkPath = (routesArray: string[], pathname: string) => {
    return routesArray.some((rawPath) => {
        const path = rawPath.length > 1 && rawPath.endsWith("/")
            ? rawPath.slice(0, -1)
            : rawPath;
        if (pathname === path) return true;
        if (path === "/") return true;
        return pathname.startsWith(`${path}/`);
    });
};

export const withRoutes = (pathname: string) => ({
    isPrivate: checkPath(routes.private, pathname),
    isPublic: checkPath(routes.public, pathname),
    isShared: checkPath(routes.shared, pathname),
});
