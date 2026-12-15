interface LobsterMarkProps {
  size: number;
  className?: string;
}

/** Keep the default companion synchronized with the application's brand icon. */
export default function LobsterMark({ size, className }: LobsterMarkProps) {
  return (
    <img
      className={['lobster-mark', className].filter(Boolean).join(' ')}
      src="logo.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
