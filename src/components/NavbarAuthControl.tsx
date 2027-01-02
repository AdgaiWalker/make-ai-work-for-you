import {useEffect, useRef, useState} from 'react';
import {useHistory} from '@docusaurus/router';
import {translate} from '@docusaurus/Translate';
import {
  clearGoodloopSession,
  completeGoodloopCallbackIfPresent,
  CUSPNOW_ISSUER,
  downloadMyPostsZip,
  loadGoodloopSession,
  startGoodloopLogin,
  subscribeGoodloopSession,
  type GoodloopSession,
} from '../auth/cuspnow';

interface NavbarAuthControlProps {
  mobile?: boolean;
}

export default function NavbarAuthControl({mobile = false}: NavbarAuthControlProps) {
  const history = useHistory();
  const [session, setSession] = useState<GoodloopSession | null>(null);
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setSession(loadGoodloopSession());
    const unsubscribe = subscribeGoodloopSession((next) => {
      if (active) setSession(next);
    });
    void completeGoodloopCallbackIfPresent().then(({session: completed, returnPath}) => {
      if (!active) return;
      if (completed) setSession(completed);
      if (
        returnPath &&
        returnPath !== `${window.location.pathname}${window.location.search}${window.location.hash}`
      ) {
        history.replace(returnPath);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [history]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const signInLabel = translate({id: 'navbar.auth.signIn', message: '登录'});
  const accountLabel = translate({id: 'navbar.auth.account', message: '账号设置'});
  const exportLabel = translate({id: 'navbar.auth.export', message: '导出我的帖子'});
  const exportingLabel = translate({id: 'navbar.auth.exporting', message: '正在导出…'});
  const signOutLabel = translate({id: 'navbar.auth.signOut', message: '退出'});
  const menuAriaLabel = translate({id: 'navbar.auth.menuAria', message: '账号菜单'});

  async function handleExport() {
    if (!session || exporting) return;
    setExporting(true);
    try {
      await downloadMyPostsZip(session.accessToken);
    } finally {
      setExporting(false);
      setOpen(false);
    }
  }

  if (mobile) {
    if (!session) {
      return (
        <li className="menu__list-item">
          <button
            type="button"
            className="menu__link gl-auth-mobile-btn"
            onClick={() => void startGoodloopLogin()}
          >
            {signInLabel}
          </button>
        </li>
      );
    }
    return (
      <li className="menu__list-item gl-auth-mobile-group">
        <div className="menu__link gl-auth-mobile-handle">@{session.handle}</div>
        <a
          href={`${CUSPNOW_ISSUER}/account`}
          target="_blank"
          rel="noopener noreferrer"
          className="menu__link"
        >
          {accountLabel}
        </a>
        <button
          type="button"
          className="menu__link gl-auth-mobile-btn"
          disabled={exporting}
          onClick={() => void handleExport()}
        >
          {exporting ? exportingLabel : exportLabel}
        </button>
        <button
          type="button"
          className="menu__link gl-auth-mobile-btn"
          onClick={() => clearGoodloopSession()}
        >
          {signOutLabel}
        </button>
      </li>
    );
  }

  return (
    <div className="navbar__item gl-auth-nav" ref={containerRef}>
      {session ? (
        <>
          <button
            type="button"
            className="gl-auth-btn gl-auth-btn--signed"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={menuAriaLabel}
            onClick={() => setOpen((prev) => !prev)}
          >
            @{session.handle}
          </button>
          {open ? (
            <div className="gl-auth-popover" role="menu" aria-label={menuAriaLabel}>
              <a
                href={`${CUSPNOW_ISSUER}/account`}
                target="_blank"
                rel="noopener noreferrer"
                className="gl-auth-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                {accountLabel}
              </a>
              <button
                type="button"
                className="gl-auth-item"
                role="menuitem"
                disabled={exporting}
                onClick={() => void handleExport()}
              >
                {exporting ? exportingLabel : exportLabel}
              </button>
              <button
                type="button"
                className="gl-auth-item"
                role="menuitem"
                onClick={() => {
                  clearGoodloopSession();
                  setOpen(false);
                }}
              >
                {signOutLabel}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <button
          type="button"
          className="gl-auth-btn"
          onClick={() => void startGoodloopLogin()}
        >
          {signInLabel}
        </button>
      )}
    </div>
  );
}
