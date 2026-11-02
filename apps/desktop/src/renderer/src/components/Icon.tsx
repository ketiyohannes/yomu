const paths = {
  library: 'M4 5h4v14H4zM10 5h4v14h-4zM16.5 5.5l3.5 1-3.4 13-3.6-1z',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  sidebar: 'M4 5h16v14H4zM9.5 5v14',
  back: 'M14.5 6 8.5 12l6 6',
  next: 'M9.5 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  play: 'M8 5.5v13l10-6.5z',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  folder: 'M3.5 6.5h6l2 2h9v10h-17z',
  retry: 'M19 12a7 7 0 1 1-2.05-4.95M19 5v4h-4',
  external: 'M14 5h5v5M19 5l-8 8M17 14v5H5V7h5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
  moon: 'M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z',
  system: 'M4 5h16v11H4zM9 20h6M12 16v4',
  fitScreen: 'M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4',
  fitWidth: 'M3 12h18M6.5 8.5 3 12l3.5 3.5M17.5 8.5 21 12l-3.5 3.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  stack: 'M6 4h12v3H6zM4 9h16v11H4z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
