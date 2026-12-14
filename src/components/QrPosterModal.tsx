import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrPosterModalProps {
  open: boolean;
  viewerUrl: string;
  teamName: string;
  onClose: () => void;
}

/**
 * 大会会場の受付や掲示板に貼れる「閲覧専用リンク」QRコードポスター生成モーダル
 * ※ 必ず viewer 権限の安全なリンクのみを受け取って表示する
 */
export const QrPosterModal: React.FC<QrPosterModalProps> = ({
  open,
  viewerUrl,
  teamName,
  onClose,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!open || !viewerUrl) return;
    let active = true;
    QRCode.toDataURL(viewerUrl, {
      width: 340,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f2447',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setErrorMsg('');
        }
      })
      .catch(() => {
        if (active) setErrorMsg('QRコードの生成に失敗しました');
      });
    return () => {
      active = false;
    };
  }, [open, viewerUrl]);

  if (!open) return null;

  const handlePrintPoster = () => {
    document.body.classList.add('qr-print-active');
    const cleanup = () => {
      document.body.classList.remove('qr-print-active');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // ブラウザによっては afterprint が発火しない環境への保険
    setTimeout(() => document.body.classList.remove('qr-print-active'), 1500);
  };

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `JLC大会速報QR_${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
  };

  return (
    <div
      className="modal-backdrop qr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="閲覧専用QRコード"
      onClick={onClose}
    >
      <div className="modal-card qr-poster-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-title no-print">
          <span>📱 会場掲示用 閲覧専用QRコード</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        {/* 印刷対象ポスター本体 */}
        <div className="qr-poster-sheet">
          <div className="qr-poster-badge">👁 閲覧専用・リアルタイム速報</div>
          <h2 className="qr-poster-title">{teamName || 'JLC 日本伐木選手権'}</h2>
          <p className="qr-poster-sub">リアルタイム順位表・競技進捗</p>

          {errorMsg ? (
            <div className="alert alert-danger">{errorMsg}</div>
          ) : dataUrl ? (
            <div className="qr-img-wrap">
              <img src={dataUrl} alt="大会リアルタイム速報 閲覧専用QRコード" className="qr-img" />
            </div>
          ) : (
            <div style={{ padding: 40, color: 'var(--text-muted)' }}>QRコード生成中...</div>
          )}

          <div className="qr-poster-guide">
            <div>1. スマホのカメラで上のQRコードを読み取る</div>
            <div>2. ログイン不要で全選手の点数・順位・進行が見られます</div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
              ※ 閲覧専用のため点数の書き換えはできません
            </div>
          </div>
        </div>

        <div className="field-grid stack-mobile no-print" style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-primary" onClick={handlePrintPoster} disabled={!dataUrl}>
            🖨 受付掲示用に印刷
          </button>
          <button type="button" className="btn btn-outline" onClick={handleDownloadPng} disabled={!dataUrl}>
            🖼 QR画像を保存
          </button>
        </div>
      </div>
    </div>
  );
};
