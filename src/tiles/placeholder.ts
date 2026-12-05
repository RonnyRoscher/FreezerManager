const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360">
<rect width="480" height="360" fill="#e8eef5"/>
<g stroke="#9fb3c8" stroke-width="14" stroke-linecap="round" fill="none" transform="translate(240 180)">
<path d="M0-95V95M-82-47 82 47M-82 47 82-47"/>
<path d="M-22-73 0-50 22-73M-22 73 0 50 22 73M-74-18-52-30-55-58M74 18 52 30 55 58M-74 18-52 30-55 58M74-18 52-30 55-58"/>
</g>
</svg>`;

/** Neutral snowflake shown when a tile has no photo or the photo does not load. */
export const PLACEHOLDER_SRC = `data:image/svg+xml,${encodeURIComponent(SVG)}`;
