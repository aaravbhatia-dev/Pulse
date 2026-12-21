import { ImageResponse } from 'next/og';

// Phase 8C invite card as a link preview (WhatsApp, iMessage): the FINAL invite template
// rendered at 1200×630. Obsidian canvas, aurora glow, rings, chip, headline, one action.

export const OG_SIZE = { width: 1200, height: 630 };

function Rings({ size }: { size: number }) {
  const stroke = size * 0.085;
  const radii = [0.43, 0.3, 0.17].map((k) => k * size);
  const colors = ['#3B82F6', '#10B981', '#F59E0B'];
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {radii.map((r, i) => (
        <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colors[i]} strokeWidth={stroke} />
      ))}
    </svg>
  );
}

export function inviteImage({ chip, title, body, action }: { chip: string; title: string; body: string; action: string }): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          padding: 72,
          gap: 60,
          backgroundColor: '#09090B',
          backgroundImage:
            'radial-gradient(circle at 8% 50%, rgba(59,130,246,0.30) 0%, rgba(59,130,246,0) 42%), radial-gradient(circle at 96% 0%, rgba(255,90,54,0.24) 0%, rgba(255,90,54,0) 40%)',
          color: '#FAFAFA',
          fontFamily: 'sans-serif',
          position: 'relative',
        }}
      >
        <Rings size={260} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, backgroundColor: '#18181B', border: '2px solid rgba(255,255,255,0.1)', borderRadius: 999, padding: '10px 24px', alignSelf: 'flex-start' }}>
            <div style={{ width: 14, height: 14, borderRadius: 999, backgroundColor: '#10B981' }} />
            <div style={{ fontSize: 26, fontWeight: 600 }}>{chip}</div>
          </div>
          <div style={{ fontSize: 64, fontWeight: 800, letterSpacing: -1 }}>{title}</div>
          <div style={{ fontSize: 30, color: '#A1A1AA', maxWidth: 640 }}>{body}</div>
          <div style={{ display: 'flex', backgroundColor: '#FF5A36', borderRadius: 999, padding: '20px 44px', alignSelf: 'flex-start', marginTop: 8 }}>
            <div style={{ color: '#09090B', fontSize: 30, fontWeight: 700 }}>{action}</div>
          </div>
        </div>
        <svg width="400" height="40" viewBox="0 0 200 20" style={{ position: 'absolute', bottom: 28, right: 72, opacity: 0.35 }}>
          <polyline points="0,10 50,10 60,2 70,18 80,10 120,10 130,3 140,16 150,10 200,10" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    OG_SIZE,
  );
}
