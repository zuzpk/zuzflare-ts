const imgLoader = ({ src, width, quality }: { src: string; width: number; quality?: number }) => {
    // Serve local public assets and pre-sized CDN URLs as-is.
    if (src.startsWith("/") || src.includes("wh:")) {
        return src;
    }
    return `${src}/wh:${width}/q:${quality || 75}`;
};

export default imgLoader;
