'use strict';
'require view';
'require fs';
'require ui';
'require poll';

// LuCI front end for the H5000M netmode backend (Rust v1.9.x contract).
//
// Simplified revision:
// - the 8-tile status matrix (and its decorative CSS/animation layer) is gone;
//   the hero card and the two uplink cards carry the same information.
// - split repair now issues the new `align` command (one-click align, default
//   fire-and-forget with a detached align-worker); the old synchronous
//   `reconcile` is an internal serialised pass in the new backend and is no
//   longer a UI action.
// - the split alert surfaces the backend's split_detail breakdown.
//
// Invariants strictly enforced:
// 1. IPv4 and IPv6 leave through the same uplink (family split alert).
// 2. Backup uplink failover preserved by default; explicit confirm for only-mode.
// 3. Graded liveness evaluation (up, pending, idle, down).

return view.extend({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,

	statusCommand: function() {
		return fs.exec('/usr/sbin/h5000m-netmode-status').catch(function() {
			return { stdout: '' };
		});
	},

	// First paint must not wait for the backend.  One `status` pass walks
	// netifd, ubus and the whole routing table; on a router SoC that is most of
	// a second, and waiting for it here used to hold the entire page blank.
	// The shell is drawn from an empty snapshot instead and the real numbers
	// are swapped in by refreshStatus() as soon as they exist.
	load: function() {
		return Promise.resolve({ stdout: '' });
	},

	loadDeviceMap: function() {
		return fs.exec('/usr/sbin/h5000m-netmode', [ 'list-devices' ]).then(L.bind(function(res) {
			var devices = [];
			(res.stdout || '').trim().split(/\n/).forEach(function(name) {
				name = name.trim();
				if (name && devices.indexOf(name) < 0)
					devices.push(name);
			});
			this.availableDevices = devices;
			this.deviceSourceError = false;
		}, this)).catch(L.bind(function() {
			// 后端不可达时禁止前端捏造设备名：本地猜测的 eth0/eth1/eth2 会把用户
			// 引向错误的接口映射（这正是"前端自己猜状态"要消灭的行为）。空列表
			// 加显式错误标记，让下拉框如实反映"后端没有给出任何可用接口"。
			this.availableDevices = [];
			this.deviceSourceError = true;
		}, this)).then(L.bind(function() {
			return fs.exec('/usr/sbin/h5000m-netmode', [ 'get-device-map' ]);
		}, this)).then(L.bind(function(res) {
			var map = {};
			(res.stdout || '').trim().split(/\n/).forEach(function(line) {
				var pos = line.indexOf('=');
				if (pos > -1)
					map[line.substring(0, pos)] = line.substring(pos + 1);
			});
			this.deviceMap = map;
		}, this)).catch(L.bind(function() {
			// 同上：映射读取失败时保持空对象，不伪造 wan/modem 绑定。空映射在
			// 下拉框里表现为"未绑定"，与后端 get-device-map 失败的事实一致。
			this.deviceMap = {};
		}, this));
	},

	parseStatus: function(res) {
		var data = {};
		(res.stdout || '').trim().split(/\n/).forEach(function(line) {
			var pos = line.indexOf('=');
			if (pos > -1)
				data[line.substring(0, pos)] = line.substring(pos + 1);
		});
		return data;
	},

	styleNode: function() {
		return E('style', {}, [
			/* ================= 主题变量（浅色 / 暗黑） ================= */
			'.h5net{',
				'--h5-blue:#2563eb;--h5-blue-strong:#1d4ed8;--h5-blue-soft:rgba(37,99,235,0.10);--h5-blue-glow:rgba(37,99,235,0.22);',
				'--h5-green:#059669;--h5-green-soft:rgba(5,150,105,0.11);--h5-green-glow:rgba(5,150,105,0.24);',
				'--h5-amber:#d97706;--h5-amber-soft:rgba(217,119,6,0.11);--h5-amber-border:rgba(217,119,6,0.28);',
				'--h5-red:#dc2626;--h5-red-soft:rgba(220,38,38,0.10);--h5-red-glow:rgba(220,38,38,0.22);',
				'--h5-cyan:#0891b2;--h5-cyan-soft:rgba(8,145,178,0.11);',
				'--h5-card-bg:rgba(255,255,255,0.94);',
				'--h5-card-border:rgba(203,213,225,0.85);',
				'--h5-card-border-strong:rgba(148,163,184,0.55);',
				'--h5-surface-subtle:rgba(241,245,249,0.82);',
				'--h5-surface-hover:rgba(248,250,252,0.98);',
				'--h5-toggle-off:#cbd5e1;--h5-toggle-knob:#ffffff;',
				'--h5-card-shadow:0 1px 2px rgba(15,23,42,0.04),0 12px 30px -12px rgba(15,23,42,0.14);',
				'--h5-text-main:#0f172a;--h5-text-sub:#475569;--h5-text-muted:#94a3b8;',
				'max-width:1180px;margin:0 auto;padding:0 0 24px;color:var(--h5-text-main);',
				'font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"PingFang SC","Microsoft YaHei",sans-serif;',
			'}',
			'.h5net *{box-sizing:border-box}',
			'@media(prefers-color-scheme:dark){.h5net{',
				'--h5-card-bg:rgba(30,41,59,0.88);',
				'--h5-card-border:rgba(71,85,105,0.65);',
				'--h5-card-border-strong:rgba(100,116,139,0.65);',
				'--h5-surface-subtle:rgba(51,65,85,0.55);',
				'--h5-surface-hover:rgba(51,65,85,0.72);',
				'--h5-toggle-off:rgba(100,116,139,0.82);--h5-toggle-knob:#ffffff;',
				'--h5-card-shadow:0 12px 32px -12px rgba(0,0,0,0.55);',
				'--h5-blue:#60a5fa;--h5-green:#34d399;--h5-amber:#fbbf24;--h5-red:#f87171;--h5-cyan:#22d3ee;',
				'--h5-text-main:#f8fafc;--h5-text-sub:#cbd5e1;--h5-text-muted:#94a3b8;',
			'}}',
			'[data-theme="dark"] .h5net{',
				'--h5-card-bg:rgba(30,41,59,0.88);',
				'--h5-card-border:rgba(71,85,105,0.65);',
				'--h5-card-border-strong:rgba(100,116,139,0.65);',
				'--h5-surface-subtle:rgba(51,65,85,0.55);',
				'--h5-surface-hover:rgba(51,65,85,0.72);',
				'--h5-toggle-off:rgba(100,116,139,0.82);--h5-toggle-knob:#ffffff;',
				'--h5-card-shadow:0 12px 32px -12px rgba(0,0,0,0.55);',
				'--h5-blue:#60a5fa;--h5-green:#34d399;--h5-amber:#fbbf24;--h5-red:#f87171;--h5-cyan:#22d3ee;',
				'--h5-text-main:#f8fafc;--h5-text-sub:#cbd5e1;--h5-text-muted:#94a3b8;',
			'}',

			/* ================= 首屏骨架占位 ================= */
			'.h5net .h5net-sk{',
				'display:inline-block;min-width:56px;height:10px;border-radius:6px;',
				'background:linear-gradient(90deg,rgba(148,163,184,0.16),rgba(148,163,184,0.32),rgba(148,163,184,0.16));',
				'background-size:200% 100%;animation:h5net-sk 1.2s ease-in-out infinite;color:transparent;',
				'user-select:none;-webkit-user-select:none;overflow:hidden;text-indent:-9999px;',
			'}',
			'@keyframes h5net-sk{0%{background-position:200% 0}100%{background-position:-200% 0}}',
			'@media(prefers-reduced-motion:reduce){.h5net *{animation-duration:0.001ms!important;animation-iteration-count:1!important;transition-duration:0.001ms!important}}',

			/* ================= 顶部 Hero 出口看板 ================= */
			'.h5net .h5net-hero{',
				'display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:stretch;gap:0;',
				'margin:0 0 16px;padding:20px 24px;border-radius:22px;',
				'background:var(--h5-card-bg);border:1px solid var(--h5-card-border);',
				'box-shadow:var(--h5-card-shadow);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);',
				'position:relative;overflow:hidden;',
			'}',
			'.h5net .h5net-hero:before{',
				'content:"";position:absolute;top:0;left:0;right:0;height:4px;',
				'background:linear-gradient(90deg,var(--h5-blue),var(--h5-cyan),var(--h5-green));opacity:0.95;',
			'}',
			'.h5net .h5net-hero.hero-tone-pending:before{background:linear-gradient(90deg,var(--h5-amber),#fbbf24)}',
			'.h5net .h5net-hero.hero-tone-down:before{background:linear-gradient(90deg,var(--h5-red),#f87171)}',
			'.h5net .h5net-hero.hero-tone-off:before{background:linear-gradient(90deg,#94a3b8,#cbd5e1)}',
			'.h5net .hero-slot{display:flex;align-items:center;gap:16px;min-width:0;position:relative;z-index:1}',
			'.h5net .hero-div{width:1px;margin:2px 24px;background:linear-gradient(180deg,transparent,var(--h5-card-border-strong),transparent)}',
			'.h5net .hero-svgbox{',
				'width:60px;height:60px;flex:none;display:grid;place-items:center;border-radius:18px;',
				'background:var(--h5-blue-soft);color:var(--h5-blue);transition:background .25s,color .25s,box-shadow .25s;',
				'box-shadow:inset 0 0 0 1px rgba(15,23,42,0.04),inset 0 1px 0 rgba(255,255,255,0.38);',
			'}',
			'.h5net .hero-svgbox.cell{background:var(--h5-cyan-soft);color:var(--h5-cyan)}',
			'.h5net .hero-svgbox.tone-pending{background:var(--h5-amber-soft);color:var(--h5-amber)}',
			'.h5net .hero-svgbox.tone-down{background:var(--h5-red-soft);color:var(--h5-red)}',
			'.h5net .hero-svgbox.tone-off{background:rgba(148,163,184,0.14);color:#94a3b8}',
			'.h5net .hero-svgbox svg{width:48px;height:48px;display:block;overflow:visible;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.12))}',
			'.h5net .hero-info{flex:1;min-width:0}',
			'.h5net .hero-topline{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;margin-bottom:6px}',
			'.h5net .hero-title{font-size:17px;font-weight:750;line-height:1.35;color:var(--h5-text-main);margin:0;overflow-wrap:anywhere}',
			'.h5net .hero-badge{',
				'display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;',
				'font-size:11.5px;font-weight:700;letter-spacing:0.2px;white-space:nowrap;',
			'}',
			'.h5net .hero-badge.is-up{background:var(--h5-green-soft);color:var(--h5-green);box-shadow:0 0 0 1px rgba(5,150,105,0.12) inset}',
			'.h5net .hero-badge.is-pending{background:var(--h5-amber-soft);color:var(--h5-amber);box-shadow:0 0 0 1px var(--h5-amber-border) inset}',
			'.h5net .hero-badge.is-down{background:var(--h5-red-soft);color:var(--h5-red);box-shadow:0 0 0 1px rgba(220,38,38,0.2) inset}',
			'.h5net .hero-badge.is-off{background:rgba(148,163,184,0.14);color:#64748b}',
			'.h5net .hero-pulse-dot{width:6px;height:6px;border-radius:50%;background:currentColor;animation:h5-beacon 1.8s infinite}',
			'.h5net .hero-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;font-size:12.5px;color:var(--h5-text-sub);line-height:1.55}',
			'.h5net .hero-meta .pill{padding:2px 8px;border-radius:7px;background:var(--h5-surface-subtle);font-weight:700;color:var(--h5-text-main)}',
			'.h5net .hero-meta .iface{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-weight:700;color:var(--h5-text-main)}',
			'.h5net .hero-hint{margin-top:7px;color:var(--h5-text-muted);font-size:12px;line-height:1.5;white-space:normal;overflow-wrap:anywhere}',

			/* ================= 通知 / 告警条 ================= */
			'.h5net-note{margin:0 0 16px;padding:12px 16px;border-radius:14px;font-size:13px;line-height:1.55;display:flex;align-items:flex-start;gap:8px;border:1px solid transparent;box-shadow:0 1px 2px rgba(15,23,42,0.03)}',
			'.h5net-note{background:var(--h5-blue-soft);color:var(--h5-blue);border-color:rgba(37,99,235,0.18)}',
			'.h5net-note.ok{background:var(--h5-green-soft);color:var(--h5-green);border-color:rgba(5,150,105,0.18)}',
			'.h5net-note.alert{background:var(--h5-red-soft);color:var(--h5-red);border-color:rgba(220,38,38,0.24);font-weight:600}',
			'.h5net-note.warn{background:var(--h5-amber-soft);color:var(--h5-amber);border-color:var(--h5-amber-border)}',
			'.h5net-note.multi{flex-direction:column;align-items:flex-start;gap:4px}',

			/* ================= 出口卡片 ================= */
			'.h5net .h5net-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}',
			'.h5net .h5net-card{',
				'position:relative;display:flex;flex-direction:column;padding:20px;',
				'background:var(--h5-card-bg);border:1.5px solid var(--h5-card-border);border-radius:20px;',
				'box-shadow:var(--h5-card-shadow);cursor:pointer;user-select:none;',
				'transition:transform .2s ease,border-color .2s ease,box-shadow .2s ease,opacity .2s ease;outline:none;',
			'}',
			'@media(hover:hover){.h5net .h5net-card:hover{transform:translateY(-2px);box-shadow:0 16px 34px -14px rgba(15,23,42,0.22)}}',
			'.h5net .h5net-card:focus-visible{outline:3px solid var(--h5-blue-glow);outline-offset:2px}',
			'.h5net .h5net-card.selected{border-color:var(--h5-blue);box-shadow:0 0 0 3px var(--h5-blue-glow),var(--h5-card-shadow)}',
			'.h5net .h5net-card.active{border-color:var(--h5-green);box-shadow:0 0 0 3px var(--h5-green-glow),var(--h5-card-shadow)}',
			'.h5net .h5net-card.unselected{opacity:0.86}',
			'.h5net .h5net-card.loading{cursor:default;pointer-events:none}',
			'.h5net .h5net-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;font-size:15px;font-weight:700}',
			'.h5net .h5net-card-body{display:flex;align-items:center;gap:8px}',
			'.h5net .h5net-cardtop{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}',
			'.h5net .h5net-name{display:flex;align-items:center;gap:12px;min-width:0}',
			'.h5net .h5net-icon{',
				'width:50px;height:50px;flex:none;display:grid;place-items:center;border-radius:15px;',
				'background:var(--h5-blue-soft);color:var(--h5-blue);transition:background .25s,color .25s,box-shadow .25s;',
				'box-shadow:inset 0 0 0 1px rgba(15,23,42,0.04),inset 0 1px 0 rgba(255,255,255,0.38);',
			'}',
			'.h5net .h5net-card.modem .h5net-icon{background:var(--h5-cyan-soft);color:var(--h5-cyan)}',
			'.h5net .h5net-icon.tone-pending{background:var(--h5-amber-soft);color:var(--h5-amber)}',
			'.h5net .h5net-icon.tone-down{background:var(--h5-red-soft);color:var(--h5-red)}',
			'.h5net .h5net-icon.tone-off{background:rgba(148,163,184,0.14);color:#94a3b8}',
			'.h5net .h5net-icon svg{width:36px;height:36px;display:block;overflow:visible;filter:drop-shadow(0 2px 4px rgba(15,23,42,0.12))}',
			'.h5net .h5net-name h3{margin:0 0 4px;font-size:16px;font-weight:750;line-height:1.3;color:var(--h5-text-main)}',
			'.h5net .h5net-role{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:var(--h5-surface-subtle);color:var(--h5-text-sub);font-size:11.5px;font-weight:650;line-height:1.45}',
			'.h5net .h5net-card.selected .h5net-role{background:var(--h5-blue-soft);color:var(--h5-blue);font-weight:700}',
			'.h5net .h5net-card.active .h5net-role{background:var(--h5-green-soft);color:var(--h5-green);font-weight:700}',
			'.h5net .h5net-state{display:inline-flex;align-items:center;gap:6px;flex:none;padding:4px 10px;border-radius:999px;background:var(--h5-red-soft);font-size:11.5px;font-weight:700;color:var(--h5-red);white-space:nowrap}',
			'.h5net .h5net-state:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}',
			'.h5net .h5net-state.up{background:var(--h5-green-soft);color:var(--h5-green)}',
			'.h5net .h5net-state.up:before{box-shadow:0 0 0 3px var(--h5-green-soft);animation:h5-beacon 1.8s infinite}',
			'.h5net .h5net-state.pending{background:var(--h5-amber-soft);color:var(--h5-amber)}',
			'.h5net .h5net-state.idle{background:rgba(148,163,184,0.14);color:#64748b}',
			'.h5net .h5net-protos{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}',
			'.h5net .h5net-proto{',
				'display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:9px;',
				'background:var(--h5-surface-subtle);border:1px solid transparent;',
				'font-size:12px;font-weight:650;color:var(--h5-text-sub);line-height:1.35;',
			'}',
			'.h5net .h5net-proto.current{background:var(--h5-green-soft);color:var(--h5-green);border-color:rgba(5,150,105,0.18)}',
			'.h5net .h5net-proto.dead{background:var(--h5-red-soft);color:var(--h5-red);border-color:rgba(220,38,38,0.16)}',
			'.h5net .h5net-healthrow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;font-size:11.5px;color:var(--h5-text-muted)}',
			'.h5net .h5net-health{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;background:var(--h5-surface-subtle);color:var(--h5-text-sub);font-weight:650}',
			'.h5net .h5net-health:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.7}',
			'.h5net .h5net-health.up{background:var(--h5-green-soft);color:var(--h5-green)}',
			'.h5net .h5net-health.down{background:var(--h5-red-soft);color:var(--h5-red)}',
			'.h5net .h5net-health.unknown{color:var(--h5-text-muted)}',
			'.h5net .h5net-device-row{',
				'display:flex;align-items:center;gap:10px;margin-top:12px;padding-top:12px;',
				'border-top:1px dashed var(--h5-card-border);',
			'}',
			'.h5net .h5net-device-row label{font-size:12px;font-weight:650;color:var(--h5-text-sub);white-space:nowrap}',
			'.h5net .h5net-device-empty{font-size:12px;color:var(--h5-text-muted);font-style:italic}',
			'.h5net .h5net-card.menu-open{z-index:30;transform:none}',
			'@media(hover:hover){.h5net .h5net-card.menu-open:hover{transform:none}}',
			'.h5net .h5net-select{position:relative;flex:1;min-width:0}',
			'.h5net .h5net-select-trigger{',
				'position:relative;display:flex;align-items:center;gap:8px;width:100%;min-width:0;min-height:40px;',
				'padding:8px 34px 8px 11px;border:1px solid var(--h5-card-border-strong);border-radius:10px;',
				'background:var(--h5-card-bg);color:var(--h5-text-main);font-family:inherit;font-size:13.5px;font-weight:650;',
				'line-height:1.4;text-align:left;cursor:pointer;outline:none;-webkit-appearance:none;appearance:none;',
				'box-shadow:none;-webkit-tap-highlight-color:transparent;transition:border-color .16s,box-shadow .16s,background-color .16s;',
			'}',
			'@media(hover:hover){.h5net .h5net-select-trigger:hover:not(:disabled){border-color:var(--h5-blue);background:var(--h5-surface-hover)}}',
			'.h5net .h5net-select-trigger:focus-visible,.h5net .h5net-select.open .h5net-select-trigger{border-color:var(--h5-blue);box-shadow:0 0 0 3px var(--h5-blue-glow);background:var(--h5-card-bg)}',
			'.h5net .h5net-select-trigger:disabled{opacity:.62;cursor:not-allowed}',
			'.h5net .h5net-select-val{display:flex;align-items:center;gap:7px;flex:1;min-width:0;overflow:hidden}',
			'.h5net .h5net-select-dev{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px;font-weight:700;letter-spacing:.01em}',
			'.h5net .h5net-select-dev.is-empty{font-family:inherit;font-size:13px;font-weight:600;color:var(--h5-text-muted)}',
			'.h5net .h5net-select-chev{position:absolute;right:13px;top:50%;width:7px;height:7px;border-right:2px solid var(--h5-text-sub);border-bottom:2px solid var(--h5-text-sub);transform:translateY(-70%) rotate(45deg);pointer-events:none;opacity:.8;transition:transform .18s,border-color .18s}',
			'.h5net .h5net-select.open .h5net-select-chev{transform:translateY(-20%) rotate(-135deg);border-color:var(--h5-blue)}',
			'.h5net .h5net-select-scrim{position:fixed;inset:0;z-index:70;background:transparent}',
			'.h5net .h5net-select-menu{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:71;padding:6px;border-radius:14px;background:var(--h5-card-bg);border:1px solid var(--h5-card-border);box-shadow:0 18px 40px -16px rgba(15,23,42,0.42);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);max-height:250px;overflow-y:auto;overscroll-behavior:contain;animation:h5net-menu-in .14s ease-out}',
			'.h5net .h5net-select-opt{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:38px;padding:8px 10px;border:0;border-radius:9px;background:transparent;color:var(--h5-text-main);font-family:inherit;font-size:13px;font-weight:650;line-height:1.4;text-align:left;cursor:pointer;outline:none;box-shadow:none;-webkit-appearance:none;appearance:none;-webkit-tap-highlight-color:transparent;transition:background-color .12s,color .12s}',
			'.h5net .h5net-select-opt + .h5net-select-opt{margin-top:2px}',
			'@media(hover:hover){.h5net .h5net-select-opt:hover:not(:disabled){background:var(--h5-surface-hover)}}',
			'.h5net .h5net-select-opt:focus-visible{background:var(--h5-surface-hover);box-shadow:inset 0 0 0 2px var(--h5-blue-glow)}',
			'.h5net .h5net-select-opt.is-selected,.h5net .h5net-select-opt.is-selected:hover{background:var(--h5-blue-soft);color:var(--h5-blue)}',
			'.h5net .h5net-select-opt:disabled{opacity:.52;cursor:not-allowed}',
			'.h5net .h5net-select-opt-main{display:flex;align-items:center;gap:7px;min-width:0}',
			'.h5net .h5net-select-opt-dev{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px;font-weight:700;letter-spacing:.01em}',
			'.h5net .h5net-select-opt-tag{flex:none;padding:2px 6px;border-radius:999px;background:var(--h5-surface-subtle);color:var(--h5-text-muted);font-family:inherit;font-size:10.5px;font-weight:650;line-height:1.4;white-space:nowrap}',
			'.h5net .h5net-select-opt.is-selected .h5net-select-opt-tag{background:rgba(37,99,235,0.14);color:var(--h5-blue)}',
			'.h5net .h5net-select-opt-check{position:relative;flex:none;width:14px;height:14px;color:var(--h5-blue);opacity:0}',
			'.h5net .h5net-select-opt.is-selected .h5net-select-opt-check{opacity:1}',
			'.h5net .h5net-select-opt-check:before{content:"";position:absolute;left:3px;top:1px;width:5px;height:9px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg)}',
			'@keyframes h5net-menu-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}',
			'.h5net .h5net-cardfoot{margin-top:14px;padding-top:14px;border-top:1px dashed var(--h5-card-border);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.18fr);gap:10px;align-items:stretch}',
			'.h5net .h5net-pick,.h5net .h5net-link{',
				'min-height:40px;display:inline-flex;align-items:center;justify-content:center;text-align:center;',
				'padding:8px 10px;border-radius:10px;cursor:pointer;font:inherit;font-size:12.5px;font-weight:700;',
				'line-height:1.3;transition:background .18s,color .18s,border-color .18s,box-shadow .18s;',
			'}',
			'.h5net .h5net-pick{border:1px solid var(--h5-blue);background:var(--h5-blue-soft);color:var(--h5-blue)}',
			'@media(hover:hover){.h5net .h5net-pick:hover:not([disabled]){background:var(--h5-blue);color:#fff}}',
			'.h5net .h5net-pick.is-on{border-color:var(--h5-green);background:var(--h5-green-soft);color:var(--h5-green);cursor:default}',
			'.h5net .h5net-link{border:1px solid var(--h5-amber-border);background:var(--h5-amber-soft);color:var(--h5-amber)}',
			'@media(hover:hover){.h5net .h5net-link:hover:not([disabled]){background:var(--h5-amber);border-color:var(--h5-amber);color:#fff}}',
			'.h5net .h5net-link.priority{border-color:var(--h5-red);background:var(--h5-red-soft);color:var(--h5-red);box-shadow:0 0 0 2px rgba(220,38,38,0.08)}',
			'@media(hover:hover){.h5net .h5net-link.priority:hover:not([disabled]){background:var(--h5-red);border-color:var(--h5-red);color:#fff}}',
			'.h5net .h5net-link.is-on{border-color:var(--h5-green);background:var(--h5-green-soft);color:var(--h5-green);cursor:default;box-shadow:none}',
			'.h5net .h5net-pick[disabled],.h5net .h5net-link[disabled]{opacity:.62;cursor:default;box-shadow:none}',
			'.h5net .h5net-pick.is-on[disabled],.h5net .h5net-link.is-on[disabled]{opacity:1;cursor:default}',
			'.h5net .h5net-pick:focus-visible,.h5net .h5net-link:focus-visible{outline:3px solid var(--h5-blue-glow);outline-offset:2px}',

			/* ================= 底部状态与操作区 ================= */
			'.h5net .h5net-foot{',
				'display:flex;flex-direction:column;gap:12px;',
				'margin-top:16px;padding:16px 20px;border-radius:18px;',
				'background:var(--h5-card-bg);border:1px solid var(--h5-card-border);box-shadow:var(--h5-card-shadow);',
			'}',
			'.h5net .h5net-footinfo{display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap}',
			'.h5net .h5net-meta{display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--h5-text-sub);font-size:12px;line-height:1.6}',
			'.h5net .h5net-meta > span{display:inline-flex;align-items:center;gap:3px}',
			'.h5net .h5net-meta b{font-weight:700;color:var(--h5-text-main)}',
			'.h5net .h5net-meta .off{color:var(--h5-amber)}',
			'.h5net .h5net-sync{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:var(--h5-green-soft);color:var(--h5-green);font-size:11.5px;font-weight:700;white-space:nowrap}',
			'.h5net .h5net-sync.is-dirty{background:var(--h5-amber-soft);color:var(--h5-amber)}',
			'.h5net .h5net-priority-tip{padding:8px 11px;border-radius:10px;background:var(--h5-amber-soft);color:var(--h5-amber);font-size:12px;line-height:1.5}',
			'.h5net .h5net-buttons{display:flex;justify-content:flex-end;align-items:center;gap:10px;flex-wrap:wrap;padding-top:12px;border-top:1px dashed var(--h5-card-border)}',
			'.h5net .h5net-buttons .cbi-button{min-width:112px;min-height:40px;padding:9px 16px;border-radius:10px;font-weight:700;font-size:13px;box-shadow:none}',
			'.h5net .h5net-buttons .cbi-button:disabled{opacity:.48;cursor:not-allowed}',
			'.h5net .h5net-buttons .h5net-apply{background:#2563eb;border:1px solid #2563eb;color:#fff;box-shadow:0 5px 14px -6px var(--h5-blue-glow)}',
			'@media(hover:hover){.h5net .h5net-buttons .h5net-apply:hover:not([disabled]){background:#1d4ed8;border-color:#1d4ed8}}',
			'.h5net .h5net-switch-on{background:var(--h5-green-soft);color:var(--h5-green);border:1px solid rgba(5,150,105,0.24)}',
			'.h5net .h5net-switch-off{background:var(--h5-amber-soft);color:var(--h5-amber);border:1px solid var(--h5-amber-border)}',

			/* ================= 动效：hero / 卡片图标 ================= */
			'@keyframes h5-beacon{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.45;transform:scale(1.18)}}',
			'@keyframes h5-dash{to{stroke-dashoffset:-24}}',
			'@keyframes h5-dash-fast{to{stroke-dashoffset:-18}}',
			'@keyframes h5-pulse{0%,100%{opacity:0.35;transform:scale(0.88)}50%{opacity:1;transform:scale(1.12)}}',
			'@keyframes h5-wave{0%,100%{opacity:0.22;transform:scale(0.9)}50%{opacity:1;transform:scale(1.06)}}',
			'@keyframes h5-ring{to{transform:rotate(360deg)}}',
			'.h5net .svg-dash{animation:h5-dash 1.35s linear infinite}',
			'.h5net .svg-dash-fast{animation:h5-dash-fast 0.9s linear infinite}',
			'.h5net .svg-pulse{transform-box:fill-box;transform-origin:center;animation:h5-pulse 1.8s ease-in-out infinite}',
			'.h5net .svg-wave{transform-box:fill-box;transform-origin:50% 100%;vector-effect:non-scaling-stroke;animation:h5-wave 1.8s cubic-bezier(0.4,0,0.2,1) infinite}',
			'.h5net .svg-wave2{animation-delay:.28s}',
			'.h5net .svg-wave3{animation-delay:.56s}',
			'.h5net .hero-tone-pending .svg-dash,.h5net .hero-tone-pending .svg-dash-fast{animation-duration:1.8s}',
			'.h5net .hero-tone-pending .svg-pulse{animation-duration:2.4s}',
			'.h5net.is-motion-paused .svg-dash,.h5net.is-motion-paused .svg-dash-fast,.h5net.is-motion-paused .svg-pulse,.h5net.is-motion-paused .svg-wave{animation-play-state:paused}',
			'.h5net .is-idle svg *,.h5net .tone-down svg *,.h5net .tone-off svg *{animation:none!important}',

			/* ================= 切换进度 ================= */
			'.h5net .h5net-switch{margin:0 0 16px;padding:14px 18px;border-radius:16px;background:var(--h5-card-bg);border:1px solid var(--h5-card-border);box-shadow:var(--h5-card-shadow)}',
			'.h5net .h5net-switch.busy{border-color:var(--h5-blue)}',
			'.h5net .h5net-switch.failed{border-color:var(--h5-red)}',
			'.h5net .h5net-switch-head{display:flex;align-items:center;gap:9px;font-size:13.5px;font-weight:700;color:var(--h5-text-main)}',
			'.h5net .h5net-switch-head .spin{width:14px;height:14px;border-radius:50%;border:2px solid var(--h5-blue);border-top-color:transparent;animation:h5-ring .8s linear infinite}',
			'.h5net .h5net-switch-head .dot-ok{width:9px;height:9px;border-radius:50%;background:var(--h5-green)}',
			'.h5net .h5net-switch-head .dot-fail{width:9px;height:9px;border-radius:50%;background:var(--h5-red)}',
			'.h5net .h5net-switch-meta{margin-top:6px;color:var(--h5-text-sub);font-size:12px;line-height:1.7;word-break:break-word}',
			'.h5net .h5net-switch-meta code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px}',
			'.h5net .h5net-switch-meta span{display:inline-block;margin-right:12px}',
			'.h5net .h5net-switch-steps{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}',
			'.h5net .h5net-switch-step{padding:4px 9px;border-radius:999px;font-size:11.5px;font-weight:650;background:var(--h5-surface-subtle);color:var(--h5-text-muted)}',
			'.h5net .h5net-switch-step.done{background:var(--h5-green-soft);color:var(--h5-green)}',
			'.h5net .h5net-switch-step.active{background:#2563eb;color:#fff;animation:h5-pulse 1.4s ease-in-out infinite}',
			'.h5net .h5net-switch-step.failed{background:var(--h5-red-soft);color:var(--h5-red)}',
			'.h5net .h5net-switch-actions{margin-top:10px;display:flex;justify-content:flex-end}',

			/* ================= 设备映射来源徽标 ================= */
			'.h5net .h5net-dev-src{font-size:11px;padding:2px 8px;border-radius:6px;white-space:nowrap;background:var(--h5-surface-subtle);color:var(--h5-text-sub);font-weight:650}',

			'@media(prefers-color-scheme:dark){.h5net .h5net-pick:hover:not([disabled]),.h5net .h5net-link:hover:not([disabled]){color:#0f172a}}',
			'[data-theme="dark"] .h5net .h5net-pick:hover:not([disabled]),[data-theme="dark"] .h5net .h5net-link:hover:not([disabled]){color:#0f172a}',
			/* ================= 响应式配置弹窗（PC 右侧抽屉 / 移动端底部面板） ================= */
			'.h5net-shell{display:block}',
			'.h5net.h5net-modal-host{position:fixed;inset:0;z-index:100000;max-width:none;width:auto;margin:0;padding:0;pointer-events:none}',
			'.h5net .h5net-modal-overlay{position:fixed;inset:0;z-index:100000;display:flex;justify-content:flex-end;align-items:stretch;background:rgba(15,23,42,0.48);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);pointer-events:auto;animation:h5net-modal-fade .18s ease-out}',
			'.h5net .h5net-modal-panel{position:relative;width:min(460px,100vw);height:100%;max-height:100vh;display:flex;flex-direction:column;background:var(--h5-card-bg);border-left:1px solid var(--h5-card-border);box-shadow:-18px 0 48px -20px rgba(15,23,42,0.45);overflow:hidden;outline:none;animation:h5net-drawer-in .22s ease-out}',
			'.h5net .h5net-modal-grab{display:none}',
			'.h5net .h5net-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:20px 20px 14px;border-bottom:1px solid var(--h5-card-border);flex:none}',
			'.h5net .h5net-modal-title{margin:0;font-size:16px;font-weight:750;color:var(--h5-text-main)}',
			'.h5net .h5net-modal-sub{margin:4px 0 0;font-size:12px;line-height:1.55;color:var(--h5-text-sub)}',
			'.h5net .h5net-modal-close{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:10px;border:1px solid var(--h5-card-border-strong);background:var(--h5-surface-subtle);color:var(--h5-text-sub);font-size:20px;line-height:1;cursor:pointer;font-family:inherit}',
			'@media(hover:hover){.h5net .h5net-modal-close:hover:not([disabled]){background:var(--h5-surface-hover);color:var(--h5-text-main)}}',
			'.h5net .h5net-modal-close:focus-visible{outline:3px solid var(--h5-blue-glow);outline-offset:2px}',
			'.h5net .h5net-modal-close[disabled]{opacity:.5;cursor:default}',
			'.h5net .h5net-modal-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:6px 20px 18px}',
			'.h5net .h5net-cfg-section{padding:14px 0;border-bottom:1px dashed var(--h5-card-border)}',
			'.h5net .h5net-cfg-section:last-child{border-bottom:0}',
			'.h5net .h5net-cfg-group-title{margin:0 0 2px;font-size:12.5px;font-weight:750;color:var(--h5-text-main)}',
			'.h5net .h5net-cfg-group-desc{margin:0 0 8px;font-size:11.5px;line-height:1.5;color:var(--h5-text-muted)}',
			'.h5net .h5net-cfg-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:10px 0}',
			'.h5net .h5net-cfg-label{font-size:13px;font-weight:650;color:var(--h5-text-main);line-height:1.45;word-break:break-word}',
			'.h5net .h5net-cfg-hint{margin-top:3px;font-size:11.5px;line-height:1.5;color:var(--h5-text-muted);font-weight:400}',
			'.h5net .h5net-cfg-inputwrap{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;flex:none;white-space:nowrap}',
			'.h5net .h5net-modal-panel .h5net-cfg-field .h5net-cfg-input{flex:0 0 auto;width:92px!important;min-width:0!important;max-width:92px!important;height:38px;min-height:38px;padding:0 10px;border:1px solid var(--h5-card-border-strong);border-radius:10px;background-color:var(--h5-surface-subtle);color:var(--h5-text-main);font-family:inherit;font-size:13.5px;font-weight:650;line-height:1;text-align:right;outline:none;appearance:none;-webkit-appearance:none;box-shadow:none;transition:border-color .16s,box-shadow .16s,background-color .16s}',
			'.h5net .h5net-modal-panel .h5net-cfg-field .h5net-cfg-input:focus{border-color:var(--h5-blue);box-shadow:0 0 0 3px var(--h5-blue-glow);background-color:var(--h5-card-bg)}',
			'.h5net .h5net-modal-panel .h5net-cfg-field .h5net-cfg-input.invalid{border-color:var(--h5-red);box-shadow:0 0 0 3px var(--h5-red-glow)}',
			'.h5net .h5net-modal-panel .h5net-cfg-field .h5net-cfg-input:disabled{opacity:.6;cursor:not-allowed}',
			'.h5net .h5net-cfg-unit{flex:none;font-size:12px;line-height:1;color:var(--h5-text-muted);min-width:14px}',
			'.h5net .h5net-cfg-err{display:block;margin-top:3px;font-size:11px;line-height:1.4;color:var(--h5-red)}',
			'.h5net .h5net-cfg-switch{position:relative;display:inline-flex;align-items:center;flex:none;cursor:pointer;padding:5px;margin:-5px;border:0;background:none;box-shadow:none;-webkit-tap-highlight-color:transparent}',
			'.h5net .h5net-cfg-switch input{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-width:0!important;margin:0!important;padding:0!important;opacity:0!important;appearance:none!important;-webkit-appearance:none!important;cursor:pointer!important;z-index:2}',
			'.h5net .h5net-cfg-switch input:before,.h5net .h5net-cfg-switch input:after{display:none!important;content:none!important;border:0!important;background:none!important;box-shadow:none!important;mask:none!important;-webkit-mask:none!important}',
			'.h5net .h5net-cfg-switch-track{position:relative;display:block;width:46px;height:26px;border-radius:999px;background:var(--h5-toggle-off);box-shadow:inset 0 1px 2px rgba(15,23,42,0.12);transition:background-color .18s;pointer-events:none}',
			'.h5net .h5net-cfg-switch-track:after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:var(--h5-toggle-knob);box-shadow:0 1px 3px rgba(15,23,42,0.28);transition:transform .18s}',
			'.h5net .h5net-cfg-switch input:checked + .h5net-cfg-switch-track{background:var(--h5-blue)}',
			'.h5net .h5net-cfg-switch input:checked + .h5net-cfg-switch-track:after{transform:translateX(20px)}',
			'.h5net .h5net-cfg-switch input:focus-visible + .h5net-cfg-switch-track{outline:3px solid var(--h5-blue-glow);outline-offset:2px}',
			'.h5net .h5net-cfg-switch input:disabled{cursor:not-allowed!important}',
			'.h5net .h5net-cfg-switch input:disabled + .h5net-cfg-switch-track{opacity:.55}',
			'.h5net .h5net-modal-message{margin:10px 0 0;padding:9px 11px;border-radius:10px;font-size:12px;line-height:1.5}',
			'.h5net .h5net-modal-message.error{background:var(--h5-red-soft);color:var(--h5-red)}',
			'.h5net .h5net-modal-message.ok{background:var(--h5-green-soft);color:var(--h5-green)}',
			'.h5net .h5net-modal-message:empty{display:none}',
			'.h5net .h5net-modal-loading{display:flex;align-items:center;justify-content:center;gap:8px;padding:42px 12px;color:var(--h5-text-sub);font-size:12.5px}',
			'.h5net .h5net-modal-loading .spin{width:14px;height:14px;border-radius:50%;border:2px solid var(--h5-blue);border-top-color:transparent;animation:h5-ring .8s linear infinite}',
			'.h5net .h5net-modal-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 20px calc(14px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--h5-card-border);background:var(--h5-card-bg)}',
			'.h5net .h5net-modal-state{font-size:11.5px;font-weight:650;color:var(--h5-green)}',
			'.h5net .h5net-modal-state.is-dirty{color:var(--h5-amber)}',
			'.h5net .h5net-modal-actions{display:flex;gap:8px;align-items:center;margin-left:auto}',
			'.h5net .h5net-modal-actions .cbi-button{min-height:38px;padding:8px 14px;border-radius:10px;font-weight:700;font-size:12.5px}',
			'.h5net .h5net-modal-actions .h5net-modal-close-foot{background:var(--h5-surface-subtle);border:1px solid var(--h5-card-border-strong);color:var(--h5-text-main)}',
			'.h5net .h5net-modal-actions .h5net-modal-save{background:#2563eb;border:1px solid #2563eb;color:#fff}',
			'.h5net .h5net-modal-actions .h5net-modal-save:disabled{opacity:.48;cursor:not-allowed}',
			'.h5net .h5net-modal-actions .cbi-button:disabled{cursor:not-allowed}',
			'.h5net .h5net-modal-confirm{position:absolute;inset:0;z-index:5;display:grid;place-items:center;padding:20px;background:rgba(15,23,42,0.42);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px)}',
			'.h5net .h5net-modal-confirm-box{width:min(320px,100%);padding:18px;border-radius:16px;background:var(--h5-card-bg);border:1px solid var(--h5-card-border);box-shadow:var(--h5-card-shadow)}',
			'.h5net .h5net-modal-confirm-title{margin:0 0 6px;font-size:14px;font-weight:750;color:var(--h5-text-main)}',
			'.h5net .h5net-modal-confirm-text{margin:0 0 14px;font-size:12px;line-height:1.6;color:var(--h5-text-sub)}',
			'.h5net .h5net-modal-confirm-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}',
			'.h5net .h5net-modal-confirm-actions .cbi-button{min-height:36px;padding:7px 12px;border-radius:9px;font-size:12px;font-weight:700}',
			'.h5net .h5net-modal-stay{background:var(--h5-surface-subtle);border:1px solid var(--h5-card-border-strong);color:var(--h5-text-main)}',
			'.h5net .h5net-modal-discard{background:var(--h5-red-soft);border:1px solid rgba(220,38,38,0.28);color:var(--h5-red)}',
			'@keyframes h5net-modal-fade{from{opacity:0}to{opacity:1}}',
			'@keyframes h5net-drawer-in{from{transform:translateX(36px);opacity:0.7}to{transform:translateX(0);opacity:1}}',
			'@keyframes h5net-sheet-in{from{transform:translateY(40px);opacity:0.7}to{transform:translateY(0);opacity:1}}',
			'@media(max-width:820px){',
				'.h5net .h5net-modal-overlay{align-items:flex-end;justify-content:center}',
				'.h5net .h5net-modal-panel{width:100%;height:auto;max-height:88vh;border-left:0;border-top:1px solid var(--h5-card-border);border-radius:22px 22px 0 0;box-shadow:0 -16px 44px -18px rgba(15,23,42,0.45);animation:h5net-sheet-in .24s ease-out}',
				'.h5net .h5net-modal-grab{display:block;width:42px;height:4px;border-radius:999px;background:var(--h5-card-border-strong);margin:8px auto 0;flex:none}',
				'.h5net .h5net-modal-head{padding:12px 16px}',
				'.h5net .h5net-modal-body{padding:4px 16px 14px}',
				'.h5net .h5net-modal-foot{padding:10px 16px calc(12px + env(safe-area-inset-bottom,0px))}',
				'.h5net .h5net-cfg-field{gap:10px;padding:9px 0}',
				'.h5net .h5net-modal-panel .h5net-cfg-field .h5net-cfg-input{width:96px!important;max-width:96px!important;height:42px;min-height:42px;font-size:16px}',
				'.h5net .h5net-modal-close{width:38px;height:38px}',
			'}',
			'.h5net .h5net-buttons .h5net-config-open{background:var(--h5-surface-subtle);border:1px solid var(--h5-card-border-strong);color:var(--h5-text-main);box-shadow:none}',
			'@media(hover:hover){.h5net .h5net-buttons .h5net-config-open:hover:not([disabled]){background:var(--h5-surface-hover);border-color:var(--h5-blue);color:var(--h5-blue)}}',

			/* ================= 响应式排版 ================= */
			'@media(max-width:960px){',
				'.h5net .h5net-hero{grid-template-columns:1fr;gap:16px;padding:18px 18px 16px}',
				'.h5net .hero-div{width:100%;height:1px;margin:2px 0 4px;background:linear-gradient(90deg,transparent,var(--h5-card-border-strong),transparent)}',
			'}',
			'@media(max-width:720px){',
				'.h5net .h5net-grid{grid-template-columns:1fr}',
				'.h5net .h5net-footinfo{flex-direction:column;align-items:flex-start}',
				'.h5net .h5net-buttons{flex-direction:column;align-items:stretch}',
				'.h5net .h5net-buttons .cbi-button{width:100%}',
			'}',
			'@media(max-width:640px){',
				'.h5net .h5net-hero{padding:16px 14px;border-radius:18px}',
				'.h5net .hero-slot{align-items:flex-start;gap:12px}',
				'.h5net .hero-svgbox{width:48px;height:48px;border-radius:14px}',
				'.h5net .hero-svgbox svg{width:38px;height:38px}',
				'.h5net .hero-title{font-size:15px}',
				'.h5net .hero-hint{display:block;white-space:normal}',
				'.h5net .hero-meta > span:nth-child(2){display:none}',
				'.h5net .h5net-card{padding:16px;border-radius:18px}',
				'.h5net .h5net-cardtop{flex-wrap:wrap}',
				'.h5net .h5net-cardfoot{grid-template-columns:1fr}',
				'.h5net .h5net-foot{padding:14px}',
				'.h5net .h5net-note{padding:12px 14px}',
				// iOS Safari 会对 <16px 的表单控件聚焦时自动放大页面（用户截图里
				// 整个下拉框被放大到遮住卡片即由此触发）；移动端强制 16px。
				'.h5net .h5net-select-trigger{min-height:44px;font-size:14px}',
				'.h5net .h5net-select-dev{font-size:13px}',
				'.h5net .h5net-select-menu{top:calc(100% + 8px);border-radius:16px;padding:6px}',
				'.h5net .h5net-select-opt{min-height:46px;padding:10px 12px;font-size:14px}',
				'.h5net .h5net-select-opt-dev{font-size:13px}',
			'}',
			'@media(pointer:coarse){.h5net .h5net-select-trigger{min-height:44px}}',
		].join(''));
	},

	// 卡片主图标：高精细动态 SVG
	iconSvg: function(kind) {
		if (kind === 'modem') {
			// 5G 模组：基站天线三层辐射波 + 中心信标
			return '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none">'
				+ '<path d="M8 23a16 16 0 0 1 32 0" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" class="svg-wave svg-wave3" opacity=".32"/>'
				+ '<path d="M13 23a11 11 0 0 1 22 0" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" class="svg-wave svg-wave2" opacity=".62"/>'
				+ '<path d="M18 23a6 6 0 0 1 12 0" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" class="svg-wave"/>'
				+ '<circle cx="24" cy="23" r="3" fill="currentColor" class="svg-pulse"/>'
				+ '<path d="M24 26v15M18 41h12M21 34l3-7 3 7M18 37h12" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'
				+ '</svg>';
		}

		// 有线 WAN：RJ45 千兆网口 + 端口内流动数据包 + 双指示灯
		return '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none">'
			+ '<rect x="7" y="11" width="34" height="24" rx="7" stroke="currentColor" stroke-width="2.4"/>'
			+ '<rect x="16" y="18" width="16" height="9" rx="2" stroke="currentColor" stroke-width="1.8" opacity=".5"/>'
			+ '<path class="svg-dash" d="M19 22.5h10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 3"/>'
			+ '<circle cx="13" cy="16" r="1.9" fill="currentColor" class="svg-pulse"/>'
			+ '<circle cx="35" cy="16" r="1.9" fill="currentColor" opacity=".45"/>'
			+ '<path d="M12 27h5M12 30h3M31 27h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".35"/>'
			+ '<path d="M17 35v6M31 35v6M12 41h24" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
			+ '</svg>';
	},

	// 实时活动出口卡片图标
	exitIconSvg: function(kind) {
		if (kind === 'modem') {
			// 5G 蜂窝塔动态发射矩阵
			return '<svg viewBox="0 0 64 64" aria-label="' + _('蜂窝网络') + '" fill="none">'
				+ '<circle cx="32" cy="22" r="3.2" fill="currentColor" class="svg-pulse"/>'
				+ '<path class="svg-wave svg-wave3" d="M11 22a21 21 0 0 1 42 0" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".4"/>'
				+ '<path class="svg-wave svg-wave2" d="M17 22a15 15 0 0 1 30 0" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity=".7"/>'
				+ '<path class="svg-wave" d="M24 22a8 8 0 0 1 16 0" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
				+ '<path d="M32 25v29M25 39l7-11 7 11M22 54h20M25 45h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
				+ '</svg>';
		}
		if (kind === 'route') {
			// 多维智能路由拓扑网络
			return '<svg viewBox="0 0 64 64" aria-label="' + _('其他路由') + '" fill="none">'
				+ '<path class="svg-dash" d="M17 45C25 45 24 19 32 19s7 26 15 26" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="6 6"/>'
				+ '<circle cx="13" cy="45" r="5.5" fill="currentColor" opacity=".16"/>'
				+ '<circle cx="13" cy="45" r="2.6" fill="currentColor"/>'
				+ '<circle cx="51" cy="45" r="5.5" fill="currentColor" opacity=".16"/>'
				+ '<circle cx="51" cy="45" r="2.6" fill="currentColor"/>'
				+ '<circle cx="32" cy="19" r="7" fill="currentColor" opacity=".16" class="svg-pulse"/>'
				+ '<circle cx="32" cy="19" r="3" fill="currentColor"/>'
				+ '</svg>';
		}
		// 有线千兆光猫/WAN端口高阶微光
		return '<svg viewBox="0 0 64 64" aria-label="' + _('有线 WAN') + '" fill="none">'
			+ '<rect x="11" y="13" width="42" height="31" rx="9" stroke="currentColor" stroke-width="2.4"/>'
			+ '<rect x="21" y="21" width="22" height="16" rx="3.5" fill="currentColor" opacity=".08"/>'
			+ '<path d="M25 21v3.5M31 21v3.5M37 21v3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".55"/>'
			+ '<path class="svg-dash-fast" d="M22 30h20" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="5 4"/>'
			+ '<path d="M26 44v8M38 44v8M20 52h24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
			+ '<circle cx="17" cy="19" r="2.2" fill="currentColor" class="svg-pulse"/>'
			+ '<circle cx="47" cy="19" r="2.2" fill="currentColor" opacity=".55"/>'
			+ '</svg>';
	},
	// 顶部网关网络出口拓扑全景 SVG
	egressIconSvg: function() {
		return '<svg viewBox="0 0 64 64" role="img" aria-label="' + _('网络出口') + '" fill="none">'
			+ '<rect x="5" y="23" width="18" height="18" rx="5.5" fill="currentColor" opacity=".08"/>'
			+ '<rect x="5" y="23" width="18" height="18" rx="5.5" stroke="currentColor" stroke-width="2.4"/>'
			+ '<path d="M10 29.5h5M10 35h3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".4"/>'
			+ '<circle cx="14" cy="32" r="3" fill="currentColor" class="svg-pulse"/>'
			+ '<path class="svg-dash" d="M22 28c12 0 10-14 24-14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="4 4"/>'
			+ '<path class="svg-dash" d="M22 36c12 0 10 14 24 14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="4 4"/>'
			+ '<rect x="45" y="8" width="14" height="13" rx="4" stroke="currentColor" stroke-width="2"/>'
			+ '<circle cx="52" cy="14.5" r="2.2" fill="currentColor"/>'
			+ '<circle cx="52" cy="42" r="2.2" fill="currentColor"/>'
			+ '<path d="M52 44v11M47 55h10M49.5 50l2.5-6 2.5 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
			+ '</svg>';
	},
	exitVerdict: function(data) {
		var active4 = data.active4 || 'none';
		var active6 = data.active6 || 'none';
		var split = data.split === '1';
		var active = active4 !== 'none' ? active4 : active6;
		var daed = data.daed_exit_state || 'none';
		var self = this;

		var tone = 'tone-green', idle = false, kind, title, live, liveCls, badge, iface, role;

		function roleOf(k) {
			var order = self.modeOrder(data.mode);
			if (order.indexOf(k) < 0) return _('未纳入策略');
			if (order[0] === k) return _('首选出口');
			return (k === active) ? _('备用出口 · 已接管') : _('备用出口');
		}

		if (split) {
			kind = active4 === 'modem' ? 'modem' : 'wan';
			tone = 'tone-down';
			idle = false;
			title = _('出口分流告警');
			live = _('分流故障');
			liveCls = 'is-down';
			badge = _('IPv4 ') + this.exitLabel(active4);
			iface = this.exitDevice(data, active4);
			role = _('IPv6 ') + this.exitLabel(active6);
		}
		else if (active === 'wan' || active === 'modem') {
			var state = this.connectionState(data, active);
			kind = active;
			tone = (state.cls === 'up') ? (active === 'modem' ? 'cell' : 'tone-green')
				: (state.cls === 'pending') ? 'tone-pending'
				: (state.cls === 'idle') ? 'tone-off' : 'tone-down';
			idle = tone === 'tone-down' || tone === 'tone-off';
			title = _('当前出口：%s').format(this.exitLabel(active));
			live = (state.cls === 'up') ? _('在线中') : state.label;
			liveCls = (state.cls === 'up') ? 'is-up'
				: (state.cls === 'pending') ? 'is-pending'
				: (state.cls === 'idle') ? 'is-off' : 'is-down';
			badge = (active === 'wan') ? _('有线宽带') : _('5G / LTE');
			iface = (active === 'wan' ? data.wan_device : data.modem_device) || _('未指定');
			role = roleOf(active);
		}
		else if (active === 'other') {
			kind = 'route';
			tone = 'tone-pending';
			liveCls = 'is-pending';
			title = _('当前出口：第三方路由');
			live = _('外部接管');
			badge = (daed !== 'none') ? (_('daed 接管') ) : _('外部路由');
			iface = data.egress4 || this.exitDevice(data, active4);
			role = _('未在本策略管辖内');
		}
		else {
			kind = 'route';
			tone = 'tone-off';
			idle = true;
			liveCls = 'is-off';
			title = _('无可用网络出口');
			live = _('离线');
			badge = _('无出口');
			iface = '—';
			role = _('策略：') + this.modeLabel(data.mode);
		}

		return { tone: tone, idle: idle, kind: kind, title: title, live: live,
			liveCls: liveCls, badge: badge, iface: iface, role: role };
	},

	// 数据还没到之前的占位骨架。它复用与正式卡片完全相同的容器结构（同一套类名、
	// 同一套网格），所以数据到达后是"原地填值"而不是"换掉一块"，页面不会有跳动，
	// 也不会先闪一下代表"无出口"的红色告警。
	loadingHeroSlot: function(cls, iconSvg, title, lines) {
		var slot = E('div', { 'class': 'hero-slot ' + cls });
		var box = E('div', { 'class': 'hero-svgbox tone-off' });
		box.innerHTML = iconSvg;
		slot.appendChild(box);

		var info = E('div', { 'class': 'hero-info' });
		info.appendChild(E('div', { 'class': 'hero-topline' }, [
			E('div', { 'class': 'hero-title' }, title),
			E('div', { 'class': 'hero-badge is-off' }, [
				E('i', { 'class': 'hero-pulse-dot' }),
				E('span', {}, _('加载中'))
			])
		]));
		info.appendChild(E('div', { 'class': 'hero-meta' }, lines.map(function(line) {
			return E('span', { 'class': 'h5net-sk' }, line);
		})));
		slot.appendChild(info);
		return slot;
	},

	loadingHero: function() {
		var card = E('article', { 'class': 'h5net-hero is-idle' });
		card.appendChild(this.loadingHeroSlot('hero-egress', this.egressIconSvg(),
			_('多出口调度策略'), [ _('正在读取策略…'), '•', _('正在读取出口…') ]));
		card.appendChild(E('span', { 'class': 'hero-div' }));
		card.appendChild(this.loadingHeroSlot('hero-exit', this.exitIconSvg('none'),
			_('正在读取出口状态…'), [ _('正在读取链路…') ]));
		return card;
	},

	exitCard: function(data) {
		var v = this.exitVerdict(data);
		var card = E('article', {
			'class': 'h5net-hero hero-' + v.tone + (v.idle ? ' is-idle' : '')
		});

		card.appendChild(this.egressSlot(data));
		card.appendChild(E('span', { 'class': 'hero-div' }));
		card.appendChild(this.exitSlot(v));

		return card;
	},

	egressSlot: function(data) {
		var self = this;
		var order = this.modeOrder(data.mode);
		var active = (data.active4 && data.active4 !== 'none') ? data.active4
			: ((data.active6 && data.active6 !== 'none') ? data.active6 : 'none');

		var live, liveCls;
		if (data.split === '1') {
			live = _('分流异常'); liveCls = 'is-down';
		}
		else if (active === 'none') {
			live = _('无默认网关'); liveCls = 'is-off';
		}
		else if (active === 'other') {
			live = _('策略旁路'); liveCls = 'is-pending';
		}
		else if (order.length === 1) {
			live = _('单出口运行'); liveCls = 'is-pending';
		}
		else if (order.filter(function(k) {
			return self.connectionState(data, k).cls === 'up';
		}).length < order.length) {
			live = _('备用链路未就绪'); liveCls = 'is-pending';
		}
		else {
			live = _('双路由就绪'); liveCls = 'is-up';
		}

		var plan = order.map(function(k, i) {
			return (order.length > 1 ? (i + 1) + '. ' : '') + self.exitLabel(k);
		}).join(' ➔ ');

		var hint = _('点击卡片或“设为首选出口”调整主备；“仅用此出口”会立即独占该出口（最高优先级，可抢占正在进行的切换）。');

		var slot = E('div', { 'class': 'hero-slot hero-egress' });
		var box = E('div', { 'class': 'hero-svgbox' });
		box.innerHTML = this.egressIconSvg();

		slot.appendChild(box);
		slot.appendChild(E('div', { 'class': 'hero-info' }, [
			E('div', { 'class': 'hero-topline' }, [
				E('h2', { 'class': 'hero-title' }, _('多出口调度策略')),
				E('div', { 'class': 'hero-badge ' + liveCls }, [
					E('i', { 'class': 'hero-pulse-dot' }),
					E('span', {}, live)
				])
			]),
			E('div', { 'class': 'hero-meta' }, [
				E('span', { 'class': 'pill' }, this.modeLabel(data.mode)),
				E('span', {}, '•'),
				E('span', {}, plan)
			]),
			E('div', { 'class': 'hero-hint', 'title': hint }, hint)
		]));

		return slot;
	},

	exitSlot: function(v) {
		var slot = E('div', { 'class': 'hero-slot hero-exit' });
		var box = E('div', { 'class': 'hero-svgbox ' + v.tone });
		box.innerHTML = this.exitIconSvg(v.kind);

		slot.appendChild(box);
		slot.appendChild(E('div', { 'class': 'hero-info' }, [
			E('div', { 'class': 'hero-topline' }, [
				E('div', { 'class': 'hero-title' }, v.title),
				E('div', { 'class': 'hero-badge ' + v.liveCls }, [
					E('i', { 'class': 'hero-pulse-dot' }),
					E('span', {}, v.live)
				])
			]),
			E('div', { 'class': 'hero-meta' }, [
				E('span', { 'class': 'pill' }, v.badge),
				E('span', {}, '•'),
				E('span', { 'class': 'iface' }, v.iface),
				E('span', {}, '•'),
				E('span', {}, v.role)
			])
		]));

		return slot;
	},

	exitDevice: function(data, exit) {
		if (exit === 'wan') return data.wan_device || '—';
		if (exit === 'modem') return data.modem_device || '—';
		return data.egress4 || '—';
	},

	iconTone: function(state) {
		if (state.cls === 'up') return 'tone-live';
		if (state.cls === 'pending') return 'tone-pending';
		if (state.cls === 'idle') return 'tone-off';
		return 'tone-down';
	},

	modeLabel: function(mode) {
		if (mode === 'modem_first') return _('5G 模组优先');
		if (mode === 'wan_only') return _('仅用有线 WAN');
		if (mode === 'modem_only') return _('仅用 5G 模组');
		return _('有线 WAN 优先');
	},

	splitSentence: function(data) {
		return _('⚠️ 出口分流异常：当前 IPv4 走 %s，IPv6 走 %s。流量分离会导致部分应用鉴权或连接中断，建议立即点击“对齐出口”。')
			.format(this.exitLabel(data.active4), this.exitLabel(data.active6));
	},

	exitLabel: function(exit) {
		if (exit === 'wan') return _('有线 WAN');
		if (exit === 'modem') return _('5G 模组');
		if (exit === 'other') return _('其他路由');
		return _('无可用出口');
	},

	modeOrder: function(mode) {
		if (mode === 'modem_first') return [ 'modem', 'wan' ];
		if (mode === 'wan_only') return [ 'wan' ];
		if (mode === 'modem_only') return [ 'modem' ];
		return [ 'wan', 'modem' ];
	},

	orderMode: function(order) {
		if (order.length === 1) return order[0] === 'modem' ? 'modem_only' : 'wan_only';
		return order[0] === 'modem' ? 'modem_first' : 'wan_first';
	},

	roleLabel: function(mode, kind) {
		var order = this.modeOrder(mode);
		var position = order.indexOf(kind);
		if (position < 0) return _('未启用');
		if (order.length === 1) return _('独占出口 (无故障容灾)');
		return position === 0 ? '★ ' + _('首选主路由') : '✦ ' + _('热备用路由');
	},

	connectionState: function(data, kind) {
		var present = data[kind + '_present'];
		var available = data[kind + '_available'];
		var pending = data[kind + '_pending'];
		var carrier = data[kind + '_carrier'];
		var up4 = data[kind + '_up'] === '1';
		var up6 = data[kind + '6_up'] === '1';

		if (present !== '1') return { label: _('硬件未配置'), cls: 'idle' };
		if (up4 || up6) return { label: _('已接通运行'), cls: 'up' };

		// v1.9.x 后端的运行面证据：group_online_* 来自真实发包的健康探测，
		// *_4_ready/*_6_ready 与 addr4_/addr6_ 来自内核地址与默认路由快照。
		// netifd 的 interface up 标志可能与数据面短暂脱节（实机：wan_up=0 但
		// eth1 持有地址、有默认路由、探测在线），此时以运行面证据为准——
		// 接口明明在通，页面却报"链路离线"是最伤信任的误报。
		var online = data['group_online_' + kind] === '1';
		var hasData = (data[kind + '4_ready'] === '1' && data['addr4_' + kind] === '1') ||
			(data[kind + '6_ready'] === '1' && data['addr6_' + kind] === '1');
		if (online || hasData) return { label: _('已接通运行'), cls: 'up' };

		if (available === '1' || pending === '1') return { label: _('网络握手中'), cls: 'pending' };
		if (carrier === '0' && kind === 'wan') return { label: _('物理网线断开'), cls: '' };
		return { label: _('链路离线'), cls: '' };
	},

	healthState: function(data, kind) {
		if (data.health_check !== '1')
			return { cls: 'unknown', text: _('健康探测未启用') };
		var raw = data[kind + '_health'];
		if (raw === '1') return { cls: 'up', text: _('健康探测正常') };
		if (raw === '0') return { cls: 'down', text: _('健康探测异常') };
		return { cls: 'unknown', text: _('健康探测待定') };
	},

	selectRoute: function(kind, ev) {
		if (ev) ev.preventDefault();
		if (this.applying || this.switchRunning()) return;

		var next = kind === 'modem' ? 'modem_first' : 'wan_first';
		if (this.pendingMode === next && !this.selecting) return;

		this.selecting = true;
		this.pendingMode = next;
		this.repaint();
	},

	// 卡片上的"设为首选出口"。它和"点整张卡片"不是一回事：点卡片只是把选择
	// 暂存在页面上（接口映射这类改动要按底部的应用设置才下发），而这个按钮写着
	// 一个动作，就要把它做完——选中 + 立即下发，一步到位。两步动作配一步文案，
	// 用户只会认为它坏了，这也正是本轮要修的那个"手动设置失效"。
	//
	// 事件要阻止冒泡，否则按钮上的点击会被卡片自己的 click 再处理一次；按钮也
	// 比卡片边缘好点，小屏上不容易误触到旁边的下拉框。
	pickPrimary: function(kind, ev) {
		if (ev) { ev.preventDefault(); ev.stopPropagation(); }
		if (this.guardReady()) return;

		// 忙碌时也要说话。按钮虽然是禁用的，竞态下点击仍可能落到这里，而"点了
		// 什么都没发生"正是本轮要消灭的那件事。
		if (this.applying || this.switchRunning()) {
			ui.addNotification(null, E('p', _('切换任务正在执行，请稍候再试。')), 'info');
			return;
		}

		var want = kind === 'modem' ? 'modem_first' : 'wan_first';
		var self = this;

		// 先给出即时反馈（卡片立刻反转），再问设备要一个准数：页面记住的 mode 可能
		// 落后于路由器最近一次任务，用它来判断"要不要下发"会得出错误结论 —— 要么
		// 重复下发一次同模式，要么什么都不做。读回来的 mode 才是判据。
		this.selecting = true;
		this.pendingMode = want;
		this.repaint();

		return this.refreshStatus().then(function() {
			if (self.pendingMode === ((self.liveData || {}).mode || 'wan_first')) {
				ui.addNotification(null, E('p', _('当前已经是该出口组合，无需切换。')), 'info');
				self.selecting = false;
				self.repaint();
				return;
			}
			return self.applySelection();
		});
	},

	// “仅用此出口”是最高优先级的手动动作：点击即下发，不允许被“正在切换/
	// 正在应用/按钮禁用”挡住。后端用 gen 协议让新请求抢占在飞任务，这里只需
	// 立即把目标模式记进状态下发并持续轮询，而不是等底部“保存并应用策略”。
	selectOnly: function(kind, ev) {
		if (ev) { ev.preventDefault(); ev.stopPropagation(); }
		if (this.guardReady()) return;

		var next = kind === 'modem' ? 'modem_only' : 'wan_only';
		if (this.applying && this.applyingPriorityMode === next) return;

		this.selecting = true;
		this.pendingMode = next;
		this.repaint();
		return this.applySelection({ priority: true });
	},

	cardKeydown: function(kind, ev) {
		if (ev.key === 'Enter' || ev.key === ' ') this.selectRoute(kind, ev);
	},

	onDeviceChange: function(role, ev) {
		if (ev) ev.stopPropagation();
		var dev = (ev && ev.target && ev.target.value !== undefined) ? ev.target.value : ev;
		return this.applyDeviceChoice(role, dev);
	},

	applyDeviceChoice: function(role, dev) {
		if (!dev || this.applying || this.switchRunning()) return;

		// 后端 set-device-map 对双角色冲突（wan 与 modem 绑到同一物理口）直接
		// 拒绝并返回 64。前端在这里做同一判定并提前拦截：不弹令人生畏的失败
		// 通知，而是保持原值并说明原因。旧版会悄悄把另一角色"顶"成别的接口——
		// 那是一次用户没有批准的写操作，且顶出来的值可能是空。
		var otherRole = role === 'wan' ? 'modem' : 'wan';
		if ((this.pendingDeviceMap || {})[otherRole] === dev) {
			ui.addNotification(null, E('p',
				_('接口 %s 已绑定到另一角色。WAN 与 5G 必须使用不同的物理接口。').format(dev)), 'warning');
			return;
		}

		if ((this.pendingDeviceMap || {})[role] === dev) {
			this.deviceMenu = '';
			this.repaint();
			return;
		}

		this.pendingDeviceMap[role] = dev;
		this.deviceDirty = true;
		this.deviceMenu = '';
		this.repaint();
	},

	chooseDevice: function(kind, dev, ev) {
		if (ev) { ev.stopPropagation(); ev.preventDefault(); }
		return this.applyDeviceChoice(kind, dev);
	},

	focusDeviceTrigger: function(kind) {
		try {
			var el = document.getElementById('h5net-select-trigger-' + kind);
			if (el && typeof el.focus === 'function') el.focus({ preventScroll: true });
		} catch (e) {}
	},

	focusDeviceOption: function(kind, where) {
		var menu = document.getElementById('h5net-select-menu-' + kind);
		if (!menu) return;
		var opts = Array.prototype.slice.call(menu.querySelectorAll('.h5net-select-opt:not(:disabled)'));
		if (!opts.length) return;
		var target;
		if (where === 'last') target = opts[opts.length - 1];
		else if (where === 'selected') target = menu.querySelector('.h5net-select-opt.is-selected:not(:disabled)') || opts[0];
		else target = opts[0];
		try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) {} }
	},

	closeDeviceMenu: function(restoreFocus, ev) {
		if (ev) { ev.stopPropagation(); ev.preventDefault(); }
		var had = this.deviceMenu;
		if (!had) return;
		this.deviceMenu = '';
		this.repaint();
		if (restoreFocus) this.focusDeviceTrigger(had);
	},

	toggleDeviceMenu: function(kind, ev) {
		if (ev) { ev.stopPropagation(); ev.preventDefault(); }
		if (this.applying) return;
		if (this.deviceMenu === kind) {
			this.closeDeviceMenu(true);
			return;
		}
		this.deviceMenu = kind;
		this.repaint();
		this.focusDeviceOption(kind, 'selected');
	},

	deviceTriggerKeydown: function(kind, ev) {
		if (!ev) return;
		if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
			ev.preventDefault();
			ev.stopPropagation();
			var wasOpen = this.deviceMenu === kind;
			if (!wasOpen) {
				this.deviceMenu = kind;
				this.repaint();
			}
			this.focusDeviceOption(kind, (ev.key === 'ArrowUp' || !wasOpen) ? (ev.key === 'ArrowUp' ? 'last' : 'selected') : (ev.key === 'ArrowUp' ? 'last' : 'first'));
		} else if (ev.key === 'Escape' && this.deviceMenu === kind) {
			ev.preventDefault();
			ev.stopPropagation();
			this.closeDeviceMenu(true);
		}
	},

	deviceOptionKeydown: function(kind, ev) {
		if (!ev) return;
		var menu = document.getElementById('h5net-select-menu-' + kind);
		if (!menu) return;
		var opts = Array.prototype.slice.call(menu.querySelectorAll('.h5net-select-opt:not(:disabled)'));
		if (!opts.length) return;
		var idx = opts.indexOf(ev.currentTarget);
		if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
			ev.preventDefault();
			ev.stopPropagation();
			var next = ev.key === 'ArrowDown' ? (idx + 1) % opts.length : (idx - 1 + opts.length) % opts.length;
			try { opts[next].focus({ preventScroll: true }); } catch (e) { opts[next].focus(); }
		} else if (ev.key === 'Home' || ev.key === 'End') {
			ev.preventDefault();
			ev.stopPropagation();
			var target = ev.key === 'Home' ? opts[0] : opts[opts.length - 1];
			try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
		} else if (ev.key === 'Escape') {
			ev.preventDefault();
			ev.stopPropagation();
			this.closeDeviceMenu(true);
		}
	},

	deviceDropdown: function(kind) {
		var devices = this.availableDevices || [];
		var currentDev = (this.pendingDeviceMap || {})[kind] || '';

		// 映射来源徽标：auto=后端按角色自动判定，manual=用户指定。它解释了
		// "我还没动过下拉框，值是怎么来的"——来源是设备自己，不是页面猜的。
		var source = (this.liveData || {})[kind + '_device_source'];

		// 后端 list-devices 不可达或返回空时不渲染一个空下拉框（用户会误以为
		// 没得选是自己的问题），而是明确说明列表为什么是空的。
		if (!devices.length) {
			return E('div', { 'class': 'h5net-device-row' }, [
				E('label', {}, _('绑定物理接口')),
				E('span', { 'class': 'h5net-device-empty' },
					this.deviceSourceError ? _('后端未响应，物理接口列表不可用') : _('后端未报告任何可用物理接口'))
			]);
		}

		var stop = function(ev) { ev.stopPropagation(); };
		var open = this.deviceMenu === kind;
		var disabled = this.applying || this.switchRunning();
		var otherRole = kind === 'wan' ? 'modem' : 'wan';
		var otherDev = (this.pendingDeviceMap || {})[otherRole] || '';
		var otherLabel = otherRole === 'modem' ? '5G' : 'WAN';
		var self = this;

		var trigger = E('button', {
			'class': 'h5net-select-trigger',
			'type': 'button',
			id: 'h5net-select-trigger-' + kind,
			'aria-haspopup': 'listbox',
			'aria-expanded': open ? 'true' : 'false',
			'aria-controls': open ? 'h5net-select-menu-' + kind : null,
			'title': _('手动指定该出口对应的物理接口'),
			'disabled': disabled ? 'disabled' : null,
			'click': L.bind(this.toggleDeviceMenu, this, kind),
			'keydown': L.bind(this.deviceTriggerKeydown, this, kind)
		}, [
			E('span', { 'class': 'h5net-select-val' }, [
				E('span', { 'class': 'h5net-select-dev' + (currentDev ? '' : ' is-empty') },
					currentDev || _('选择接口'))
			]),
			E('span', { 'class': 'h5net-select-chev', 'aria-hidden': 'true' })
		]);

		var menu = null;
		if (open) {
			var scrim = E('div', {
				'class': 'h5net-select-scrim',
				'aria-hidden': 'true',
				'click': L.bind(this.closeDeviceMenu, this, false),
				'pointerdown': stop,
				'touchstart': stop
			});
			var options = devices.map(function(dev) {
				var selected = dev === currentDev;
				var usedByOther = !selected && dev === otherDev;
				var tags = [];
				if (selected) {
					tags.push(E('span', { 'class': 'h5net-select-opt-tag' }, _('当前')));
				} else if (usedByOther) {
					tags.push(E('span', { 'class': 'h5net-select-opt-tag' }, otherLabel + ' ' + _('已占用')));
				}
				return E('button', {
					'class': 'h5net-select-opt' + (selected ? ' is-selected' : '') + (usedByOther ? ' is-used' : ''),
					'type': 'button',
					'role': 'option',
					'aria-selected': selected ? 'true' : 'false',
					'disabled': usedByOther ? 'disabled' : null,
					'title': usedByOther ? _('该接口已绑定到另一出口') : null,
					'click': L.bind(self.chooseDevice, self, kind, dev),
					'keydown': L.bind(self.deviceOptionKeydown, self, kind)
				}, [
					E('span', { 'class': 'h5net-select-opt-main' }, [
						E('span', { 'class': 'h5net-select-opt-dev' }, dev)
					].concat(tags)),
					E('span', { 'class': 'h5net-select-opt-check', 'aria-hidden': 'true' })
				]);
			});
			menu = E('div', {
				'class': 'h5net-select-menu',
				id: 'h5net-select-menu-' + kind,
				'role': 'listbox',
				'aria-label': _('选择物理接口'),
				'click': stop,
				'pointerdown': stop,
				'touchstart': stop
			}, options);
		}

		var selectChildren = [ trigger ];
		if (scrim) selectChildren.push(scrim);
		if (menu) selectChildren.push(menu);
		var select = E('div', {
			'class': 'h5net-select' + (open ? ' open' : ''),
			'click': stop,
			'pointerdown': stop,
			'touchstart': stop
		}, selectChildren);

		return E('div', {
			'class': 'h5net-device-row',
			'click': stop,
			'pointerdown': stop,
			'touchstart': stop
		}, [
			E('label', {}, _('绑定物理接口')),
			select,
			source ? E('span', {
				'class': 'h5net-dev-src',
				'title': source === 'manual' ? _('该映射由用户手动指定') : _('该映射由后端按接口角色自动判定')
			}, source === 'manual' ? _('手动') : _('自动')) : null
		]);
	},

	routeCard: function(kind, data) {
		var modem = kind === 'modem';
		var up4 = data[kind + '_up'] === '1';
		var up6 = data[kind + '6_up'] === '1';
		var ready4raw = data[kind + '4_ready'];
		var ready6raw = data[kind + '6_ready'];
		var ready4 = (ready4raw === undefined || ready4raw === '') ? (up4 ? '1' : '0') : ready4raw;
		var ready6 = (ready6raw === undefined || ready6raw === '') ? (up6 ? '1' : '0') : ready6raw;
		var order = this.modeOrder(this.pendingMode);
		var selected = order.indexOf(kind) > -1;
		var isOnly = order.length === 1 && selected;
		// selected 表示“在链路上”，两种 first_* 模式下两条链路都为真；主选的判据是
		// 排序里的第一位，卡片上的主备按钮用这个。
		var primary = order[0] === kind;
		var active4 = data.active4 === kind;
		var active6 = data.active6 === kind;
		var state = this.connectionState(data, kind);
		var health = this.healthState(data, kind);
		var busy = this.switchBusy(data) || this.applying;
		var cls = 'h5net-card ' + (modem ? 'modem' : 'wan') + (selected ? ' selected' : ' unselected') + ((active4 || active6) ? ' active' : '')
			+ (busy ? ' switching' : '') + (this.deviceMenu === kind ? ' menu-open' : '');
		var onlyTitle = isOnly ? _('当前已是唯一出口，备用链路已隔离')
			: (busy ? _('立即设为唯一出口并抢占当前切换任务（最高优先级）')
				: _('将该链路设为唯一出口，另一条链路将被完全隔离，无自动故障切换保护'));

		var iconBox = E('div', { 'class': 'h5net-icon ' + this.iconTone(state) });
		iconBox.innerHTML = this.iconSvg(kind);

		return E('div', {
			'class': cls,
			'role': 'button',
			'tabindex': '0',
			'aria-pressed': selected ? 'true' : 'false',
			'click': L.bind(this.selectRoute, this, kind),
			'keydown': L.bind(this.cardKeydown, this, kind)
		}, [
			E('div', { 'class': 'h5net-cardtop' }, [
				E('div', { 'class': 'h5net-name' }, [
					iconBox,
					E('div', {}, [
						E('h3', {}, modem ? _('5G 移动蜂窝模组') : _('有线以太网 WAN')),
						E('div', { 'class': 'h5net-role' }, this.roleLabel(this.pendingMode, kind))
					])
				]),
				E('div', { 'class': 'h5net-state ' + state.cls }, state.label)
			]),
			E('div', { 'class': 'h5net-protos' }, [
				E('span', {
					'class': 'h5net-proto' + (active4 ? ' current' : (ready4 === '1' ? '' : ' dead'))
				}, active4 ? _('● IPv4 正在通信') : (ready4 === '1' ? _('○ IPv4 就绪') : _('✕ IPv4 不可用'))),
				E('span', {
					'class': 'h5net-proto' + (active6 ? ' current' : (ready6 === '1' ? '' : ' dead'))
				}, active6 ? _('● IPv6 正在通信') : (ready6 === '1' ? _('○ IPv6 就绪') : _('✕ IPv6 不可用')))
			]),
			E('div', { 'class': 'h5net-healthrow' }, [
				E('span', {}, _('链路健康')),
				E('span', { 'class': 'h5net-health ' + health.cls }, health.text)
			]),
			this.deviceDropdown(kind),
			E('div', { 'class': 'h5net-cardfoot' }, [
				E('button', {
					'class': 'h5net-pick' + (primary ? ' is-on' : ''),
					'type': 'button',
					'title': _('将这条链路设为首选出口并立即生效，另一条链路作为热备用'),
					'disabled': (primary || this.applying || this.switchBusy(data) || !this.statusReady) ? 'disabled' : null,
					'click': L.bind(this.pickPrimary, this, kind)
				}, primary ? (isOnly ? _('★ 当前唯一出口') : _('★ 当前首选出口')) : _('设为首选出口')),
				E('button', {
					'class': 'h5net-link h5net-only' + (isOnly ? ' is-on' : '') + ((busy && !isOnly) ? ' priority' : ''),
					'type': 'button',
					'title': onlyTitle,
					'disabled': (isOnly || !this.statusReady) ? 'disabled' : null,
					'click': L.bind(this.selectOnly, this, kind)
				}, isOnly ? _('当前为独占出口') : _('仅用此出口'))
			])
		]);
	},

	statusMessage: function(data) {
		var mode = data.mode || 'wan_first';
		var preferred = (mode === 'modem_first' || mode === 'modem_only') ? 'modem' : 'wan';
		var fallback = preferred === 'wan' ? 'modem' : 'wan';
		var active4 = data.active4 || 'none';
		var active6 = data.active6 || 'none';
		var active = active4 !== 'none' ? active4 : active6;

		if (data.split === '1') {
			var text = this.splitSentence(data);
			// 新后端给出的分流明细：每个协议族实际由哪个物理口承载。
			if (data.split_detail)
				text += ' [' + data.split_detail + ']';
			return { text: text, cls: 'h5net-note alert' };
		}
		if (active === 'none') {
			return { text: _('⚠️ 未发现任何可用的默认出口网关，请检查物理网线或 SIM 卡射频注网状态。'), cls: 'h5net-note alert' };
		}
		if (active === 'other') {
			// FIB 上的默认路由由插件之外的对象持有。后端给出三个独立字段
			// （external_route_source / external_physical_owner），前端如实拆开
			// 展示，不猜测、不替代后端判断。
			var SOURCE_LABELS = {
				'tun': _('VPN/TUN 隧道'),
				'mwan3': 'mwan3',
				'daed': 'daed (eBPF)',
				'sing-box': 'sing-box',
				'openclash': 'OpenClash',
				'clash': 'Clash',
				'passwall': 'PassWall',
				'homeproxy': 'HomeProxy'
			};
			var src = data.external_route_source || 'unknown';
			var srcLabel = SOURCE_LABELS[src] || _('未识别的外部路由来源');
			var owner = data.external_physical_owner || 'none';
			var ownerLabel = (owner === 'wan') ? _('有线 WAN')
				: (owner === 'modem') ? _('5G 模组')
					: (owner === 'other') ? _('未映射接口')
						: _('无法定位');
			var carrierDev = (this.deviceMap || {})[owner] || '';
			return {
				text: [
					E('span', {}, _('检测到外部路由正在上层调度数据流量（来源：%s）。本插件继续监管物理出口与主备切换，不会改动外部路由自身的路由表。').format(srcLabel)),
					E('span', {}, _('当前路由来源：%s').format(srcLabel)),
					E('span', {}, _('当前实际物理承载：%s%s').format(ownerLabel, carrierDev ? ' (' + carrierDev + ')' : ''))
				],
				cls: 'h5net-note warn multi'
			};
		}
		if (mode === 'wan_only' || mode === 'modem_only') {
			if (active === preferred) {
				return { text: _('🔒 手动独占模式：当前仅使用 %s，另一条链路已隔离，不会自动接替。').format(this.exitLabel(preferred)), cls: 'h5net-note ok' };
			}
			return { text: _('ℹ️ 当前处于单链路独占模式（%s）。容灾备选路由已停用，链路中断将直接离线。').format(this.exitLabel(preferred)), cls: 'h5net-note warn' };
		}
		if (active === fallback && active6 === 'none') {
			return { text: _('⚡ 首选 %s 异常，IPv4 已平滑降级至备用 %s；IPv6 临时下线以阻止出口分流。').format(this.exitLabel(preferred), this.exitLabel(fallback)), cls: 'h5net-note warn' };
		}
		if (active === fallback) {
			return { text: _('⚡ 首选 %s 离线，IPv4/IPv6 双栈已完整接管至备用出口 %s。').format(this.exitLabel(preferred), this.exitLabel(fallback)), cls: 'h5net-note warn' };
		}
		if (active === preferred && active6 === 'none') {
			return { text: _('IPv4 正经由首选 %s 传输。该出口暂无 IPv6 连通性，备用出口 IPv6 被策略性封锁以确保同路。').format(this.exitLabel(preferred)), cls: 'h5net-note' };
		}
		if (active === preferred) {
			return { text: _('✔ 双栈网络畅通：IPv4 与 IPv6 均稳定经由首选出口 %s 发送，热备链路就绪。').format(this.exitLabel(preferred)), cls: 'h5net-note ok' };
		}
		return { text: _('✔ 当前出口运行中：%s。').format(this.exitLabel(active)), cls: 'h5net-note ok' };
	},

	metaBar: function(data) {
		// 旧版这里印着一句静态的"强制 IPv6 伴随 IPv4"，但后端 v1.9.x 实际支持
		// 宽松模式（strict_dual_stack=0 时目标族无地址封顶 5 秒继续单栈切换），
		// 文案与行为不符。现按 status 字段如实呈现，健康探测一并带上后端
		// 报告的通过阈值（如 2/3）。
		var strict = data.strict_dual_stack === '1';
		var probe = data.health_check === '1' ? _('已就绪') : _('未开启');
		if (data.health_check === '1' && data.probe_ok_threshold)
			probe += ' (' + data.probe_ok_threshold + ')';
		return E('div', { 'class': 'h5net-meta' }, [
			E('span', {}, [
				_('守护看门狗：'),
				E('b', { 'class': data.watcher === 'on' ? '' : 'off' }, data.watcher === 'on' ? _('运行中') : _('已挂起'))
			]),
			E('span', {}, [
				_('健康探测：'),
				E('b', { 'class': data.health_check === '1' ? '' : 'off' }, probe)
			]),
			E('span', {}, [
				_('双栈策略：'),
				E('b', {}, strict ? _('严格双栈（必须同路）') : _('宽松单栈（允许暂缺 IPv6）'))
			])
		]);
	},

	// ------------------------------------------------------------------
	// 切换任务 (后台作业)
	//
	// 后端把切换做成一个后台任务：`set` 立刻返回，工作进程在后台推进状态机，中途
	// 任何一步都不阻塞 LuCI 的 HTTP/ubus 调用。因此这里从不等待网络操作本身，只
	// 轮询只读的 `status`，并把状态机当前阶段显示出来。
	// ------------------------------------------------------------------
	switchState: function(data) {
		return (data || {}).switch_state || '';
	},

	switchBusy: function(data) {
		return ((data || {}).switch_busy || '0') === '1';
	},

	switchRunning: function() {
		return this.switchBusy(this.liveData);
	},

	// `set` 在已有任务运行时会以 rc=3 返回（请求已排队），两者都不是错误。
	// 注意：execStatus() 的返回值**不是**完成信号，原因见 requestSwitch()。
	execStatus: function(args) {
		return fs.exec('/usr/sbin/h5000m-netmode', args).then(function(res) {
			return { code: (res && res.code) || 0, stdout: (res && res.stdout) || '' };
		}, function(err) {
			return {
				code: (err && err.code) || 1,
				stdout: (err && (err.stdout || '')) || ''
			};
		});
	},

	// 下发请求的返回值不能当作完成信号 —— 这是实机测出来的，不是推测：
	//
	//   * rpcd 是以 `-t 30` 启动的（/sbin/rpcd -s /var/run/ubus/ubus.sock -t 30）；
	//   * rpcd 的 file.exec 只有在它交给子进程的 stdout 与 stderr 两条管道都
	//     EOF 之后才回复，否则等到 exec 超时，SIGKILL 子进程并以 rc=249
	//     （Request timed out）回给调用方；
	//   * `set` 的本职就是 fork 一个游离的切换工作进程后立刻返回，于是同一个
	//     调用有时 0 秒成功、有时整 30 秒后失败 —— 重复跑同一条命令即可复现；
	//   * 而命令本身并不慢：CLI 形态 0.0 秒退出并建好任务，设备 1.5 秒内提交。
	//
	// 页面此前把"响应丢了"当成"下发失败"，于是弹红色错误、跳过切换轮询，并在
	// 整整 20~30 秒里把两个主备按钮按死 —— 而路由器上的切换其实已经完成了。
	// 修法：请求发出去后最多再等 grace 毫秒，之后一律回到设备上读只读状态判定。
	requestGraceMs: function() {
		return 1500;
	},

	// 切换进行中的 status 轮询间隔（毫秒）。留一点间隔是为了让出 CPU：每次
	// status 都要在路由器上跑一遍完整的 shell 解析。
	switchPollMs: function() {
		return 400;
	},

	// 谁先回来用谁。迟到的 fired 不会抛错（execStatus 自带兜底），此时判定已经
	// 由设备状态那一侧完成，所以它被丢弃是安全的。
	fireRequest: function(args) {
		var fired = this.execStatus(args);
		var patience = new Promise(function(resolve) {
			window.setTimeout(function() { resolve(null); }, this.requestGraceMs());
		}.bind(this));
		return Promise.race([ fired, patience ]);
	},

	// 只承诺"任务已建好"或"设备上没有对应任务"，不承诺切换完成 —— 切换进度交给
	// waitForSwitch() 的只读轮询。
	requestSwitch: function(mode, genBefore, startedBefore, opts) {
		opts = opts || {};
		var priority = !!opts.priority;
		var guard = {
			gen: genBefore,
			mode: mode,
			started: startedBefore || '0',
			token: opts.token,
			priority: priority
		};

		return this.fireRequest([ 'set', mode ]).then(L.bind(function(res) {
			if (res && res.code === 3) {
				ui.addNotification(null, E('p', priority
					? _('当前切换任务收到最高优先级请求：本次独占出口切换已排队，将立即接替执行。')
					: _('已有切换任务在执行，本次请求已排队，稍后自动执行。')), 'info');
				return this.waitForSwitch(90, guard);
			}
			if (res && res.code === 0) {
				ui.addNotification(null, E('p', priority
					? _('已下发最高优先级独占出口切换，正在立即切换/抢占当前任务…')
					: _('切换任务已启动，正在后台切换出口…')));
				return this.waitForSwitch(90, guard);
			}
			// 响应丢了，或者真的报错：两者都不能说明成功或失败，去设备上要准数。
			return this.confirmRequestAccepted(genBefore, guard);
		}, this));
	},

	phaseList: function(data) {
		var out = [];
		String((data || {}).switch_phases || '').trim().split(/\s+/).forEach(function(part) {
			if (!part) return;
			var pos = part.indexOf(':');
			if (pos > 0)
				out.push({ name: part.substring(0, pos), time: part.substring(pos + 1) });
		});
		return out;
	},

	phaseLabel: function(name) {
		var map = {
			PREPARING_TARGET: _('准备目标出口'),
			WAIT_IPV4: _('等待 IPv4 就绪'),
			WAIT_IPV6: _('等待 IPv6 就绪'),
			VERIFY_IPV4: _('验证 IPv4 连通性'),
			VERIFY_IPV6: _('验证 IPv6 连通性'),
			SWITCHING: _('切换默认路由'),
			VERIFY_TARGET: _('复核新出口'),
			COMMITTED: _('切换完成'),
			ROLLBACK: _('回滚'),
			FAILED: _('切换失败'),
			IDLE: _('空闲')
		};
		return map[name] || name;
	},

	// 步骤条与后端状态机同序：执行到哪一步，就点亮到哪一步。
	switchSteps: function(data) {
		var order = [ 'PREPARING_TARGET', 'WAIT_IPV4', 'WAIT_IPV6', 'VERIFY_IPV4',
			'VERIFY_IPV6', 'SWITCHING', 'VERIFY_TARGET' ];
		var state = this.switchState(data);
		var seen = {};
		this.phaseList(data).forEach(function(phase) { seen[phase.name] = phase.time; });
		return order.map(function(name) {
			var cls = 'h5net-switch-step';
			if (seen[name])
				cls += ' done';
			if (name === state)
				cls += state === 'FAILED' ? ' failed' : ' active';
			return { name: name, cls: cls, time: seen[name] || '' };
		});
	},

	switchPanel: function(data) {
		var busy = this.switchBusy(data);
		var state = this.switchState(data);
		if (!busy && state !== 'FAILED')
			return null;
		if (this.switchDismissed === state && !busy)
			return null;

		var target = (data.switch_target && data.switch_target !== 'none')
			? this.exitLabel(data.switch_target) : '';
		var meta = [];
		if (target)
			meta.push(E('span', {}, [ _('目标出口：'), E('b', {}, target) ]));
		if (data.switch_message)
			meta.push(E('span', {}, [ _('状态：'), E('b', {}, data.switch_message) ]));
		if (data.switch_elapsed)
			meta.push(E('span', {}, [ _('耗时：'), E('b', {}, data.switch_elapsed) ]));
		if (!busy) {
			meta.push(E('span', {}, [ _('失败原因：'), E('b', {}, this.switchReason(data)) ]));
			meta.push(E('span', {}, [ _('当前出口：'), E('b', {}, this.exitLabel(data.active4) + ' / ' + this.exitLabel(data.active6)) ]));
		}

		var steps = this.switchSteps(data).map(function(step) {
			return E('span', { 'class': step.cls, 'title': step.time ? step.name + ' ' + step.time : step.name },
				this.phaseLabel(step.name) + (step.time ? ' ' + step.time : ''));
		}, this);

		var children = [
			E('div', { 'class': 'h5net-switch-head' }, [
				E('span', { 'class': busy ? 'spin' : (state === 'FAILED' ? 'dot-fail' : 'dot-ok') }),
				busy ? _('正在切换出口，页面保持可用…')
					: (state === 'FAILED' ? _('上次切换未完成，已恢复到原出口') : _('出口切换完成'))
			]),
			E('div', { 'class': 'h5net-switch-meta' }, meta),
			E('div', { 'class': 'h5net-switch-steps' }, steps)
		];
		if (!busy) {
			children.push(E('div', { 'class': 'h5net-switch-actions' }, [
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': L.bind(function(ev) {
						ev.preventDefault();
						this.switchDismissed = state;
						this.repaint();
					}, this)
				}, _('知道了'))
			]));
		}
		return E('div', { 'class': 'h5net-switch ' + (busy ? 'busy' : 'failed') }, children);
	},

	// 后端的状态机原因码 -> 中文说明（未知原因原样显示）
	switchReason: function(data) {
		var map = {
			ipv4_not_ready: _('目标出口的 IPv4 未在限时内就绪'),
			ipv6_not_ready: _('目标出口的 IPv6 未在限时内就绪'),
			ipv4_not_configured: _('目标出口没有 IPv4 接口'),
			ipv6_not_configured: _('目标出口没有 IPv6 接口（双栈出口要求，拒绝切换）'),
			ipv4_unreachable: _('目标出口的 IPv4 探测不通'),
			ipv6_unreachable: _('目标出口的 IPv6 探测不通'),
			ipv4_gateway_unreachable: _('目标出口的 IPv4 网关不可达'),
			ipv4_commit_failed: _('IPv4 默认路由切换失败'),
			ipv6_commit_failed: _('IPv6 默认路由切换失败'),
			priority_verify_failed: _('切换后出口优先级校验失败'),
			priority_verify_failed_after_settle: _('静置后出口优先级校验失败'),
			target_unreachable_after_settle: _('静置后目标出口不可达'),
			policy_write_failed: _('策略写入失败'),
			prepare_failed: _('目标出口准备失败'),
			lock_busy: _('另一个配置操作正在执行，切换请求未能启动（未被静默丢弃）')
		};
		var reason = data.switch_reason || '';
		if (!reason)
			return _('未记录');
		return map[reason] || reason;
	},

	// 轮询直到后台任务结束。总时长有上限，到期后不阻塞页面，只在通知里说明仍在
	// 后台执行 —— 切换的正确性由后端的状态机与回滚保证，与页面是否停留无关。
	// 判据必须能区分"本次任务的结果"和"上一个任务留下的终态"。状态文件里的
	// state/applied 是上一个任务的遗留，而 gen/started 会先被本次请求改动，于是
	// 存在一个窗口：gen 已经前进、state 还是旧的 COMMITTED、pid 为空。只看
	// COMMITTED 就会在这个窗口里提前宣布完成 —— 实测中页面在点击后 0.8 秒就放开
	// 了两个按钮，而路由器连 PREPARING 都还没到；因为空闲轮询是 30 秒，界面还会
	// 一直停在一个路由器并不处于的模式上。
	//
	// 所以这里要求：没有任务在跑、状态机停在终态，并且至少满足其一 ——
	//   * 任务开始时间戳变了（task_begin 写入的 started），说明本次任务确实开始过；
	//   * 或者设备当前模式已经是目标模式（切换快到整个落在两次采样之间）。
	waitForSwitch: function(maxSeconds, guard) {
		var deadline = Date.now() + (maxSeconds || 90) * 1000;
		guard = guard || {};
		var stale = L.bind(function() {
			return guard.token != null && this.applyToken !== guard.token;
		}, this);

		return new Promise(L.bind(function(resolve) {
			var tick = L.bind(function() {
				if (stale()) { resolve(this.liveData); return; }
				this.statusCommand().then(L.bind(function(res) {
					// A newer priority request superseded this waiter: stop quietly
					// without overwriting the live data selected by the newer request.
					if (stale()) { resolve(this.liveData); return; }
					this.liveData = this.parseStatus(res);
					this.switchFastPoll = this.switchBusy(this.liveData);
					this.repaint();

					var state = this.switchState(this.liveData);
					var settled = state === 'COMMITTED' || state === 'FAILED' ||
						state === 'IDLE' || state === '';
					var began = ((this.liveData.switch_started) || '0') !== (guard.started || '0');
					var reached = !!guard.mode && ((this.liveData.mode) || '') === guard.mode;
					var done = !this.switchBusy(this.liveData) && settled && (began || reached);
					if (done) {
						this.applying = false;
						this.applyingPriorityMode = null;
						this.selecting = false;
						this.syncPollInterval();
						this.repaint();
						this.notifySwitchOutcome(this.liveData);
						// 任务一结束就按设备重新对齐：pendingMode 与卡片上的主备标记必须
						// 跟着真正生效的模式走，不能等到下一个空闲轮询（30 秒）才纠正。
						this.refreshStatus();
						resolve(this.liveData);
						return;
					}
					if (Date.now() >= deadline) {
						// 后台仍在执行：把控制权还给页面，任务由后端继续完成。
						this.applying = false;
						this.applyingPriorityMode = null;
						this.syncPollInterval();
						ui.addNotification(null, E('p',
							_('切换任务仍在后台执行，页面将继续自动刷新结果。')), 'info');
						resolve(this.liveData);
						return;
					}
					// 切换期间进度要跟得上：一次 status 自己就要 1~2 秒，
					// 这里再等 1 秒等于把反馈周期拉成 3 秒。空闲轮询仍是 30 秒，
					// 这个加密只作用在切换进行中的那几秒。
					window.setTimeout(tick, this.switchPollMs());
				}, this));
			}, this);
			window.setTimeout(tick, 0);
		}, this));
	},

	// 等"不再分流"这个条件，而不是等固定时长。对齐（reconcile）是同步命令，
	// 返回时工作已经做完，只是路由与 netifd 的可见性还差一点点，所以按条件收敛：
	// 条件成立就立刻收工，不再白等 1.5 秒。
	waitForAlign: function(maxSeconds) {
		var deadline = Date.now() + (maxSeconds || 12) * 1000;

		return new Promise(L.bind(function(resolve) {
			var tick = L.bind(function() {
				this.statusCommand().then(L.bind(function(res) {
					this.liveData = this.parseStatus(res);
					this.repaint();
					if (this.liveData.split !== '1' || Date.now() >= deadline) {
						resolve(this.liveData);
						return;
					}
					window.setTimeout(tick, 700);
				}, this));
			}, this);
			window.setTimeout(tick, 0);
		}, this));
	},

	notifySwitchOutcome: function(data) {
		var state = this.switchState(data);
		if (state === 'FAILED') {
			ui.addNotification(null, E('p',
				_('切换失败：') + this.switchReason(data) + _('，已保持/恢复到可用出口。')), 'danger');
			return;
		}
		if (state === 'COMMITTED') {
			var mode = data.mode || 'wan_first';
			if (mode === 'wan_only' || mode === 'modem_only') {
				ui.addNotification(null, E('p',
					_('切换完成：当前已独占 %s 出口，备用链路已隔离。').format(this.exitLabel(mode === 'modem_only' ? 'modem' : 'wan'))));
			} else {
				ui.addNotification(null, E('p',
					_('切换完成：IPv4 与 IPv6 均已经由 %s 出口。').format(this.exitLabel(data.active4 || data.active6))));
			}
		}
	},

	// 空闲刷新间隔。页面上的状态只有两个来源：用户自己的操作，以及链路事件；
	// 后者由后端秒级的看门狗在后台维护，页面没有必要用同样的频率去问。以前固定
	// 5 秒一次，每一次都要在后端跑一遍完整的 status（路由器上约 1~2 秒 CPU），
	// 等于让一个没人看的时间段长期占用 CPU。现在空闲 30 秒，切换中收紧到 1 秒。
	idlePollInterval: function() {
		return 30;
	},

	// 定时器回调统一走这里：标签页在后台时不刷新，没人看的时候不该消耗路由器。
	scheduledRefresh: function() {
		if (typeof document !== 'undefined' && document.hidden) return;
		// 切换进行中由 waitForSwitch() 的 1 秒轮询负责刷新；这里再跑一遍，等于
		// 同一份 status 每秒被算两次，路由器上的开销直接翻倍。
		if (this.applying) return;
		return this.refreshStatus();
	},

	// 轮询在后台是停摆的，回到前台若还要等下一个 30 秒周期才更新，用户会先看到
	// 一段过期状态。补一次刷新即可，仍是事件驱动而非高频轮询。
	bindVisibilityRefresh: function() {
		if (this.visBound || typeof document === 'undefined' ||
		    typeof document.addEventListener !== 'function')
			return;
		this.visBound = true;
		document.addEventListener('visibilitychange', L.bind(function() {
			this.syncMotionState();
			if (document.hidden) return;
			if (!this.statusReady || !this.liveData || this.applying) return;
			this.refreshStatus();
		}, this));
	},

	// 切换进行中把轮询间隔收紧到 1 秒（阶段变化要立刻可见），结束后回到空闲间隔。
	syncPollInterval: function() {
		var want = this.switchRunning() ? 1 : this.idlePollInterval();
		if (want === this.pollInterval)
			return;
		try {
			if (this.pollHandle != null && typeof poll.remove === 'function')
				poll.remove(this.pollHandle);
			this.pollHandle = poll.add(L.bind(this.scheduledRefresh, this), want);
			this.pollInterval = want;
		}
		catch (e) {
			// 老版本 LuCI 不支持 poll.remove：保持原有间隔即可，状态依旧会刷新。
			this.pollInterval = this.pollInterval || 5;
		}
	},

	// 数据未加载完成之前一律禁用：这些按钮的含义取决于当前出口是谁，而在出口未知
	// 时点下去可能基于过期状态发起一次切换。
	guardReady: function() {
		return !this.statusReady;
	},

	applySelection: function(opts) {
		opts = opts || {};
		var priority = !!opts.priority;
		if (this.guardReady()) return;

		// 普通“保存并应用”仍然避免重复点击；但“仅用此出口”是手动最高优先
		// 级覆盖，允许在自动切换/应用进行中再次下发，由后端 gen 协议抢占。
		if (!priority) {
			if (this.applying || this.switchRunning()) return;
		} else if (this.applying && this.applyingPriorityMode === this.pendingMode) {
			return;
		}

		var curWanDev = (this.deviceMap || {}).wan || '';
		var curModemDev = (this.deviceMap || {}).modem || '';
		var newWanDev = (this.pendingDeviceMap || {}).wan || curWanDev;
		var newModemDev = (this.pendingDeviceMap || {}).modem || curModemDev;
		var modeChanged = this.pendingMode !== ((this.liveData || {}).mode || 'wan_first');
		var deviceChanged = curWanDev !== newWanDev || curModemDev !== newModemDev;

		if (!modeChanged && !deviceChanged) {
			// 这里以前是静默 return，而且没有清掉 selecting —— selecting 会一直为真，
			// refreshStatus() 从此不再把 pendingMode 拉回设备的真实模式，页面就永久
			// 停在一个路由器并不处于的状态上：之后每次点击都被判成"无需变化"，
			// 一次都不下发，只能刷新页面才能恢复。这就是"手动设置主备失效"。
			this.selecting = false;
			this.repaint();
			return this.refreshStatus().then(function() {
				ui.addNotification(null, E('p', _('当前已经是该出口组合，无需切换。')), 'info');
			});
		}

		// 接口绑定是两次 UCI 写入，会立即返回；出口策略 `set` 只负责创建后台
		// 任务后立刻返回，真正的切换在后台进行。所以这里先写接口映射，再发起切换
		// 并轮询进度 —— 全程不阻塞页面，也不允许重复点击启动第二个切换。
		// 独占出口优先动作会跳过接口映射写入（device map 需要拿锁，可能被在飞
		// 任务拖住），把“尽快把策略切过去”放在第一位；未保存的映射仍留在底部
		// 供用户之后单独保存。
		var steps = [];
		if (!priority) {
			if (curWanDev !== newWanDev && newWanDev)
				steps.push({ label: _('有线 WAN 接口'), args: [ 'set-device-map', 'wan', newWanDev ] });
			if (curModemDev !== newModemDev && newModemDev)
				steps.push({ label: _('5G 模组接口'), args: [ 'set-device-map', 'modem', newModemDev ] });
		}

		var token = this.applyToken = (this.applyToken || 0) + 1;
		this.applying = true;
		this.deviceMenu = '';
		this.applyingPriorityMode = priority ? this.pendingMode : null;
		this.switchDismissed = null;
		this.repaint();

		var chain = Promise.resolve();
		steps.forEach(function(step) {
			chain = chain.then(function() {
				return fs.exec('/usr/sbin/h5000m-netmode', step.args).catch(function(err) {
					// 后端拒绝（如双角色冲突返回 64）时把 stderr 里的原因带出来，
					// 不能只报一个"Command failed"让用户猜。
					var detail = (err.stderr || '').trim();
					throw new Error(step.label + '：' + (detail || err.message || _('未知错误')));
				});
			});
		});

		return chain.then(L.bind(function() {
			if (this.applyToken !== token) return;
			this.selecting = false;
			if (!priority) this.deviceDirty = false;
			if (!modeChanged) {
				ui.addNotification(null, E('p', _('接口映射已保存。')));
				return this.refreshStatus().then(L.bind(function() {
					if (this.applyToken === token) {
						this.applying = false;
						this.applyingPriorityMode = null;
					}
					this.repaint();
				}, this));
			}

			var genBefore = ((this.liveData || {}).switch_gen) || '0';
			var startedBefore = ((this.liveData || {}).switch_started) || '0';
			return this.requestSwitch(this.pendingMode, genBefore, startedBefore, {
				priority: priority,
				token: token
			});
		}, this)).catch(L.bind(function(err) {
			if (this.applyToken !== token) return;
			this.applying = false;
			this.applyingPriorityMode = null;
			this.repaint();
			ui.addNotification(null, E('p', _('配置应用失败：') + ' ' + (err.message || _('未知错误'))), 'danger');
		}, this));
	},

	// `set` 是异步契约，本来就是因为它跑在"正在被切换的那条出口"上：调用方不能
	// 依赖响应一定回来。实测中确有条目的 HTTP 响应被掐断（ERR_ABORTED），而路由器
	// 上的切换照常执行并提交。把"响应丢了"直接当成"下发失败"，就会一边弹红色错误、
	// 一边跳过 waitForSwitch()，页面停在禁用状态直到下一次轮询。
	//
	// 所以这里改问设备：请求计数器有没有前进、有没有任务在跑、模式是不是已经是目标。
	// 三者都不成立才判失败。
	confirmRequestAccepted: function(genBefore, guard) {
		var target = (guard && guard.mode) || this.pendingMode;
		guard = guard || { gen: genBefore, mode: target, started: '0' };
		if (guard.token != null && this.applyToken !== guard.token)
			return Promise.resolve(this.liveData);

		return this.statusCommand().then(L.bind(function(results) {
			if (guard.token != null && this.applyToken !== guard.token)
				return this.liveData;
			var data = this.parseStatus(results);
			var genNow = data.switch_gen || '0';
			var accepted = (Number(genNow) > Number(genBefore)) ||
				data.switch_busy === '1' || data.mode === target;

			if (!accepted)
				throw new Error(_('出口策略下发失败') + _('（响应丢失，且设备上没有对应的切换任务）'));

			this.liveData = data;
			this.switchDismissed = null;
			this.repaint();
			ui.addNotification(null, E('p', _('切换任务已启动，正在后台切换出口…')));
			return this.waitForSwitch(90, guard);
		}, this));
	},

	// `align` 是新后端的一键对齐命令：默认立即返回（fork align-worker 后台推进），
	// 真正的对齐结果通过只读 status 轮询观察。旧前端调用的同步 `reconcile` 在
	// 新后端里是看门狗/hotplug 共用的内部串行化通道，不再作为 UI 动作。
	// 等待条件仍是"分流已消失"而不是固定时长：条件成立就立刻收工。
	alignExits: function() {
		if (this.guardReady()) return;
		if (this.applying || this.switchRunning()) return;

		var token = this.applyToken = (this.applyToken || 0) + 1;
		this.applying = true;
		this.applyingPriorityMode = null;
		this.repaint();

		return this.execStatus([ 'align' ]).then(L.bind(function(res) {
			if (this.applyToken !== token) return null;
			if (res.code !== 0) {
				ui.addNotification(null, E('p',
					_('对齐失败（返回码 %d）').format(res.code)), 'danger');
				return null;
			}
			ui.addNotification(null, E('p', _('已发起出口对齐，IPv6 正在对齐 IPv4 出口。')));
			return this.waitForAlign(12);
		}, this)).then(L.bind(function() {
			if (this.applyToken !== token) return;
			this.applying = false;
			this.applyingPriorityMode = null;
			return this.refreshStatus();
		}, this));
	},

	// ------------------------------------------------------------------
	// 插件总开关
	//
	// 通过后端 `set-enabled <0|1>` 落盘：关闭时后端会停止所有路由/策略操作，
	// 并把此前被停靠的 defaultroute 恢复为 1，确保关掉插件不会导致断网。
	// 这里只负责下发指令并刷新状态，不做任何 UCI 直写，保持单一写入路径。
	// ------------------------------------------------------------------
	toggleEnabled: function() {
		if (this.guardReady() || this.applying || this.switchRunning()) return;
		var target = (this.liveData && this.liveData.enabled === '1') ? '0' : '1';
		var token = this.applyToken = (this.applyToken || 0) + 1;
		this.applying = true;
		this.applyingPriorityMode = null;
		this.repaint();

		return this.execStatus([ 'set-enabled', target ]).then(L.bind(function(res) {
			if (this.applyToken !== token) return null;
			if (res.code !== 0) {
				ui.addNotification(null, E('p',
					_('切换插件开关失败（返回码 %d）').format(res.code)), 'danger');
				return null;
			}
			ui.addNotification(null, E('p', target === '1'
				? _('插件已开启，出口监管恢复工作。')
				: _('插件已关闭，路由策略交还系统，默认路由已恢复。')));
			return null;
		}, this)).then(L.bind(function() {
			if (this.applyToken !== token) return;
			this.applying = false;
			this.applyingPriorityMode = null;
			return this.refreshStatus();
		}, this));
	},

	// ------------------------------------------------------------------
	// 策略配置弹窗：PC 右侧抽屉 / 移动端底部面板
	//
	// 交互逻辑只有一套，位置由 CSS 媒体查询切换。遮罩层与面板外部不绑定任何
	// 关闭事件，只有显式关闭按钮会触发关闭流程；有未保存更改时必须经过二次确认，
	// 保存成功后保留弹窗并更新状态，避免误触导致配置丢失。
	// ------------------------------------------------------------------
	configSchema: function() {
		return [
			{
				title: _('守护与健康探测'),
				desc: _('控制周期性复算与链路健康探测频率。'),
				fields: [
					{ key: 'watcher', type: 'bool', label: _('守护看门狗'), hint: _('周期性复算路由，自动修复接口漂移与主备状态') },
					{ key: 'watch_interval', type: 'int', label: _('看门狗复算周期'), hint: _('允许范围 3–3600 秒'), min: 3, max: 3600, unit: _('秒') },
					{ key: 'health_check', type: 'bool', label: _('链路健康探测'), hint: _('按探测结果判断出口是否降级') },
					{ key: 'health_probe_interval', type: 'int', label: _('健康探测最小间隔'), hint: _('0 表示不节流；允许 0–3600 秒'), min: 0, max: 3600, unit: _('秒') }
				]
			},
			{
				title: _('双栈策略'),
				desc: _('决定 IPv6 缺失或探测失败时是否阻塞切换。'),
				fields: [
					{ key: 'strict_dual_stack', type: 'bool', label: _('严格双栈（IPv4/IPv6 必须同路）'), hint: _('关闭时目标暂缺 IPv6 可按单栈切换并停靠备用 IPv6') }
				]
			},
			{
				title: _('切换时序'),
				desc: _('等待窗口、总预算与防抖冷却参数。'),
				fields: [
					{ key: 'switch_wait_ipv4', type: 'int', label: _('等待 IPv4 就绪上限'), hint: _('允许范围 1–300 秒'), min: 1, max: 300, unit: _('秒') },
					{ key: 'switch_wait_ipv6', type: 'int', label: _('等待 IPv6 就绪上限'), hint: _('允许范围 1–300 秒'), min: 1, max: 300, unit: _('秒') },
					{ key: 'switch_budget', type: 'int', label: _('单次切换总预算'), hint: _('允许范围 5–600 秒'), min: 5, max: 600, unit: _('秒') },
					{ key: 'switch_settle', type: 'int', label: _('提交后静置窗口'), hint: _('允许范围 0–60 秒'), min: 0, max: 60, unit: _('秒') },
					{ key: 'switch_settle_warm', type: 'int', label: _('热备快速切换静置窗口'), hint: _('允许范围 0–60 秒'), min: 0, max: 60, unit: _('秒') },
					{ key: 'switch_cooldown', type: 'int', label: _('自动切换最小冷却'), hint: _('允许范围 0–3600 秒'), min: 0, max: 3600, unit: _('秒') },
					{ key: 'hotplug_debounce', type: 'int', label: _('Hotplug 事件合并窗口'), hint: _('允许范围 0–60 秒'), min: 0, max: 60, unit: _('秒') }
				]
			},
			{
				title: _('连通性判定'),
				desc: _('单次探测的尝试次数与连续失败阈值。'),
				fields: [
					{ key: 'probe_attempts', type: 'int', label: _('单轮探测总次数'), hint: _('允许范围 1–10 次'), min: 1, max: 10, unit: _('次') },
					{ key: 'probe_ok', type: 'int', label: _('判定可达成功次数'), hint: _('不能大于总尝试次数（1–10 次）'), min: 1, max: 10, unit: _('次') },
					{ key: 'probe_fail_streak', type: 'int', label: _('连续失败判定降级'), hint: _('允许范围 1–100 轮'), min: 1, max: 100, unit: _('轮') }
				]
			}
		];
	},

	loadConfigSettings: function() {
		return fs.exec('/usr/sbin/h5000m-netmode', [ 'get-settings' ]).then(L.bind(function(res) {
			if (res && res.code && res.code !== 0)
				throw new Error(String((res.stderr || res.stdout || '').trim() || _('读取配置失败（返回码 %d）').format(res.code)));
			var map = {};
			((res && res.stdout) || '').split(/\n/).forEach(function(line) {
				var pos = line.indexOf('=');
				if (pos > 0)
					map[line.substring(0, pos).trim()] = line.substring(pos + 1).trim();
			});
			var missing = [];
			this.configSchema().forEach(function(group) {
				group.fields.forEach(function(f) {
					if (map[f.key] === undefined)
						missing.push(f.key);
				});
			});
			if (missing.length)
				throw new Error(_('后端未返回完整配置：%s').format(missing.join(', ')));
			return map;
		}, this));
	},

	openConfig: function(ev) {
		if (ev && ev.stopPropagation) ev.stopPropagation();
		if (this.configOpen) return;
		this.configOpen = true;
		this.configLoading = true;
		this.configLoaded = null;
		this.configDraft = null;
		this.configDirty = false;
		this.configSaved = false;
		this.configSaving = false;
		this.configError = '';
		this.configMessage = '';
		this.configFields = {};
		this.configToken = (this.configToken || 0) + 1;
		var token = this.configToken;
		var host = E('div', { 'class': 'h5net h5net-modal-host', id: 'h5net-config-host' });
		var mount = document.getElementById('h5net-shell') || document.body;
		mount.appendChild(host);
		this.configHost = host;
		this.paintConfigLoading();
		this.loadConfigSettings().then(L.bind(function(settings) {
			if (token !== this.configToken || !this.configHost) return;
			this.configLoading = false;
			this.configLoaded = settings;
			this.configDraft = this.copyConfig(settings);
			this.configError = '';
			this.paintConfigModal();
		}, this), L.bind(function(err) {
			if (token !== this.configToken || !this.configHost) return;
			this.configLoading = false;
			this.configError = (err && err.message) ? err.message : _('无法读取当前配置');
			this.paintConfigModal();
		}, this));
	},

	copyConfig: function(src) {
		var out = {};
		if (!src) return out;
		Object.keys(src).forEach(function(k) { out[k] = String(src[k]); });
		return out;
	},

	retryConfigLoad: function(ev) {
		if (ev && ev.stopPropagation) ev.stopPropagation();
		if (this.configLoading || this.configSaving) return;
		this.configToken = (this.configToken || 0) + 1;
		var token = this.configToken;
		this.configLoading = true;
		this.configError = '';
		this.configMessage = '';
		this.paintConfigLoading();
		this.loadConfigSettings().then(L.bind(function(settings) {
			if (token !== this.configToken || !this.configHost) return;
			this.configLoading = false;
			this.configLoaded = settings;
			this.configDraft = this.copyConfig(settings);
			this.configError = '';
			this.paintConfigModal();
		}, this), L.bind(function(err) {
			if (token !== this.configToken || !this.configHost) return;
			this.configLoading = false;
			this.configError = (err && err.message) ? err.message : _('无法读取当前配置');
			this.paintConfigModal();
		}, this));
	},

	paintConfigLoading: function() {
		if (!this.configHost) return;
		this.configHost.innerHTML = '';
		var close = E('button', {
			'class': 'h5net-modal-close', 'type': 'button', id: 'h5net-cfg-x',
			'aria-label': _('关闭配置'), 'title': _('关闭配置'),
			'click': L.bind(this.requestCloseConfig, this)
		}, '×');
		var panel = E('div', {
			'class': 'h5net-modal-panel', 'role': 'dialog', 'aria-modal': 'true',
			'aria-labelledby': 'h5net-cfg-title', 'tabindex': '-1',
			'click': function(ev) { ev.stopPropagation(); }
		}, [
			E('div', { 'class': 'h5net-modal-grab', 'aria-hidden': 'true' }),
			E('header', { 'class': 'h5net-modal-head' }, [
				E('div', {}, [
					E('h2', { 'class': 'h5net-modal-title', id: 'h5net-cfg-title' }, _('策略配置')),
					E('p', { 'class': 'h5net-modal-sub' }, _('正在读取当前配置…'))
				]),
				close
			]),
			E('div', { 'class': 'h5net-modal-body' }, [
				E('div', { 'class': 'h5net-modal-loading' }, [
					E('span', { 'class': 'spin' }), _('加载中…')
				])
			])
		]);
		var overlay = E('div', {
			'class': 'h5net-modal-overlay',
			// 遮罩层点击不关闭：明确阻止事件冒泡，避免误触丢失尚未保存的修改。
			'click': function(ev) { ev.stopPropagation(); }
		}, [ panel ]);
		this.configHost.appendChild(overlay);
		try { panel.focus(); } catch (e) {}
	},

	paintConfigModal: function() {
		if (!this.configHost) return;
		this.configHost.innerHTML = '';
		this.configFields = {};
		var self = this;
		var close = E('button', {
			'class': 'h5net-modal-close', 'type': 'button', id: 'h5net-cfg-x',
			'aria-label': _('关闭配置'), 'title': _('关闭配置'),
			'click': L.bind(this.requestCloseConfig, this)
		}, '×');
		var head = E('header', { 'class': 'h5net-modal-head' }, [
			E('div', {}, [
				E('h2', { 'class': 'h5net-modal-title', id: 'h5net-cfg-title' }, _('策略配置')),
				E('p', { 'class': 'h5net-modal-sub' }, _('调整守护、健康探测与切换参数；保存后写入 UCI。'))
			]),
			close
		]);
		var bodyChildren = [];
		if (this.configError && !this.configLoaded) {
			bodyChildren.push(E('div', { 'class': 'h5net-modal-message error' }, this.configError));
			bodyChildren.push(E('div', { 'class': 'h5net-cfg-field' }, [
				E('div', {}, [
					E('div', { 'class': 'h5net-cfg-label' }, _('无法读取配置')),
					E('div', { 'class': 'h5net-cfg-hint' }, _('请确认后端服务可用后重试'))
				]),
				E('button', {
					'class': 'cbi-button h5net-modal-stay', 'type': 'button',
					'click': L.bind(this.retryConfigLoad, this)
				}, _('重试'))
			]));
		} else if (this.configDraft) {
			bodyChildren.push(E('div', { 'class': 'h5net-modal-message', id: 'h5net-cfg-msg' }, this.configMessage || ''));
			this.configSchema().forEach(function(group) {
				bodyChildren.push(E('section', { 'class': 'h5net-cfg-section' }, [
					E('h3', { 'class': 'h5net-cfg-group-title' }, group.title),
					E('p', { 'class': 'h5net-cfg-group-desc' }, group.desc)
				].concat(group.fields.map(function(field) {
					return self.configFieldNode(field);
				}))));
			});
		}
		var body = E('div', { 'class': 'h5net-modal-body' }, bodyChildren);
		var footer = null;
		if (this.configDraft) {
			footer = E('footer', { 'class': 'h5net-modal-foot' }, [
				E('span', { 'class': 'h5net-modal-state', id: 'h5net-cfg-state' }, _('已同步')),
				E('div', { 'class': 'h5net-modal-actions' }, [
					E('button', {
						'class': 'cbi-button h5net-modal-close-foot', 'type': 'button', id: 'h5net-cfg-close',
						'click': L.bind(this.requestCloseConfig, this)
					}, _('关闭')),
					E('button', {
						'class': 'cbi-button h5net-modal-save', 'type': 'button', id: 'h5net-cfg-save',
						'click': L.bind(this.saveConfig, this)
					}, _('保存配置'))
				])
			]);
		}
		var panelChildren = [
			E('div', { 'class': 'h5net-modal-grab', 'aria-hidden': 'true' }),
			head,
			body
		];
		if (footer) panelChildren.push(footer);
		var panel = E('div', {
			'class': 'h5net-modal-panel', 'role': 'dialog', 'aria-modal': 'true',
			'aria-labelledby': 'h5net-cfg-title', 'tabindex': '-1',
			'click': function(ev) { ev.stopPropagation(); }
		}, panelChildren);
		var overlay = E('div', {
			'class': 'h5net-modal-overlay',
			'click': function(ev) { ev.stopPropagation(); }
		}, [ panel ]);
		this.configHost.appendChild(overlay);
		this.syncConfigControls();
		try { panel.focus(); } catch (e) {}
	},

	configFieldNode: function(field) {
		var self = this;
		var draft = this.configDraft || {};
		var val = draft[field.key] === undefined ? '' : String(draft[field.key]);
		var err = E('span', { 'class': 'h5net-cfg-err', id: 'h5net-cfg-err-' + field.key }, '');
		var labelBlock = E('div', {}, [
			E('div', { 'class': 'h5net-cfg-label' }, field.label),
			field.hint ? E('div', { 'class': 'h5net-cfg-hint' }, field.hint) : null,
			field.type === 'int' ? err : null
		]);
		var control;
		if (field.type === 'bool') {
			var checkbox = E('input', {
				'type': 'checkbox',
				'checked': val === '1' ? 'checked' : null,
				'change': L.bind(this.onConfigInput, this, field.key, 'bool')
			});
			control = E('label', { 'class': 'h5net-cfg-switch' }, [
				checkbox, E('span', { 'class': 'h5net-cfg-switch-track' })
			]);
			this.configFields[field.key] = { input: checkbox, err: null };
		} else {
			var input = E('input', {
				'type': 'text', 'inputmode': 'numeric', 'pattern': '[0-9]*', 'autocomplete': 'off',
				'class': 'h5net-cfg-input', id: 'h5net-cfg-' + field.key, 'value': val,
				'input': L.bind(this.onConfigInput, this, field.key, 'int')
			});
			control = E('span', { 'class': 'h5net-cfg-inputwrap' }, [
				input,
				field.unit ? E('span', { 'class': 'h5net-cfg-unit' }, field.unit) : null
			]);
			this.configFields[field.key] = { input: input, err: err };
		}
		return E('div', { 'class': 'h5net-cfg-field' }, [ labelBlock, control ]);
	},

	onConfigInput: function(key, kind, ev) {
		if (!this.configDraft || !ev) return;
		if (this.configSaving) return;
		this.configDraft[key] = kind === 'bool' ? (ev.target.checked ? '1' : '0') : ev.target.value;
		this.configSaved = false;
		this.configMessage = '';
		var msg = document.getElementById('h5net-cfg-msg');
		if (msg) { msg.textContent = ''; msg.className = 'h5net-modal-message'; }
		var f = (this.configFields || {})[key];
		if (f) {
			if (f.err) f.err.textContent = '';
			if (f.input && f.input.classList) f.input.classList.remove('invalid');
		}
		this.syncConfigControls();
	},

	configDirtyNow: function() {
		if (!this.configLoaded || !this.configDraft) return false;
		var dirty = false;
		this.configSchema().forEach(function(group) {
			group.fields.forEach(function(f) {
				var a = this.configLoaded[f.key] === undefined ? '' : String(this.configLoaded[f.key]);
				var b = this.configDraft[f.key] === undefined ? '' : String(this.configDraft[f.key]);
				if (a !== b) dirty = true;
			}, this);
		}, this);
		return dirty;
	},

	syncConfigControls: function() {
		this.configDirty = this.configDirtyNow();
		var stateEl = document.getElementById('h5net-cfg-state');
		if (stateEl) {
			stateEl.textContent = this.configSaving ? _('保存中…')
				: (this.configDirty ? _('有未保存的更改')
					: (this.configSaved ? _('已保存') : _('已同步')));
			stateEl.className = 'h5net-modal-state' + (this.configDirty ? ' is-dirty' : '');
		}
		var save = document.getElementById('h5net-cfg-save');
		if (save) {
			save.disabled = this.configSaving || !this.configDirty;
			save.textContent = this.configSaving ? _('保存中…')
				: ((this.configSaved && !this.configDirty) ? _('已保存') : _('保存配置'));
		}
		var x = document.getElementById('h5net-cfg-x');
		var cf = document.getElementById('h5net-cfg-close');
		if (x) x.disabled = this.configSaving;
		if (cf) cf.disabled = this.configSaving;
		var inputs = this.configFields || {};
		var saving = this.configSaving;
		Object.keys(inputs).forEach(function(k) {
			var input = inputs[k].input;
			if (input) input.disabled = saving;
		});
	},

	validateConfigForm: function() {
		var errors = {};
		var normalized = {};
		var vals = {};
		var draft = this.configDraft || {};
		this.configSchema().forEach(function(group) {
			group.fields.forEach(function(f) {
				var raw = draft[f.key] === undefined ? '' : String(draft[f.key]).trim();
				if (f.type === 'bool') {
					vals[f.key] = raw === '1' ? '1' : '0';
					normalized[f.key] = vals[f.key];
					return;
				}
				if (!/^\d+$/.test(raw)) {
					errors[f.key] = _('请输入整数');
					return;
				}
				var n = parseInt(raw, 10);
				if (n < f.min || n > f.max) {
					errors[f.key] = _('允许范围 %d–%d').format(f.min, f.max);
					return;
				}
				vals[f.key] = String(n);
				normalized[f.key] = String(n);
			});
		});
		if (vals.probe_attempts !== undefined && vals.probe_ok !== undefined &&
			parseInt(vals.probe_ok, 10) > parseInt(vals.probe_attempts, 10)) {
			errors.probe_ok = _('不能大于单轮探测总次数');
		}
		return { errors: errors, normalized: normalized };
	},

	showConfigErrors: function(errors) {
		var fields = this.configFields || {};
		Object.keys(fields).forEach(function(k) {
			var f = fields[k];
			var msg = errors[k] || '';
			if (f.err) f.err.textContent = msg;
			if (f.input && f.input.classList) f.input.classList.toggle('invalid', !!msg);
		});
		var first = null;
		Object.keys(errors).some(function(k) {
			if (fields[k] && fields[k].input) { first = fields[k].input; return true; }
			return false;
		});
		if (first && first.focus) { try { first.focus(); } catch (e) {} }
	},

	saveConfig: function(ev) {
		if (ev && ev.stopPropagation) ev.stopPropagation();
		if (this.configSaving || !this.configDraft || !this.configLoaded) return;
		var result = this.validateConfigForm();
		if (Object.keys(result.errors).length) {
			this.showConfigErrors(result.errors);
			var msg = document.getElementById('h5net-cfg-msg');
			if (msg) { msg.textContent = _('请先修正标红的配置项。'); msg.className = 'h5net-modal-message error'; }
			return;
		}
		this.showConfigErrors({});
		this.configSaving = true;
		this.configSaved = false;
		this.configMessage = '';
		this.syncConfigControls();
		var pairs = [];
		this.configSchema().forEach(function(group) {
			group.fields.forEach(function(f) { pairs.push(f.key + '=' + result.normalized[f.key]); });
		});
		var token = this.configToken;
		fs.exec('/usr/sbin/h5000m-netmode', [ 'set-settings' ].concat(pairs)).then(L.bind(function(res) {
			if (token !== this.configToken || !this.configHost) return;
			if (res && res.code && res.code !== 0)
				throw new Error(String((res.stderr || res.stdout || '').trim() || _('保存失败（返回码 %d）').format(res.code)));
			this.configSaving = false;
			this.configDraft = this.copyConfig(result.normalized);
			this.configLoaded = this.copyConfig(result.normalized);
			this.configSaved = true;
			this.configMessage = _('配置已保存并生效。');
			var fields = this.configFields || {};
			Object.keys(fields).forEach(function(k) {
				if (fields[k].input && fields[k].input.type !== 'checkbox')
					fields[k].input.value = result.normalized[k];
			});
			var msg = document.getElementById('h5net-cfg-msg');
			if (msg) { msg.textContent = this.configMessage; msg.className = 'h5net-modal-message ok'; }
			this.syncConfigControls();
			this.refreshStatus();
		}, this)).catch(L.bind(function(err) {
			if (token !== this.configToken || !this.configHost) return;
			this.configSaving = false;
			var text = (err && err.message) ? err.message : _('保存失败');
			var msg = document.getElementById('h5net-cfg-msg');
			if (msg) { msg.textContent = text; msg.className = 'h5net-modal-message error'; }
			this.syncConfigControls();
			ui.addNotification(null, E('p', _('保存配置失败：%s').format(text)), 'danger');
		}, this));
	},

	requestCloseConfig: function(ev) {
		if (ev && ev.stopPropagation) ev.stopPropagation();
		if (this.configSaving) return;
		if (this.configDirtyNow()) {
			this.showConfigConfirm();
			return;
		}
		this.closeConfig();
	},

	showConfigConfirm: function() {
		if (!this.configHost || document.getElementById('h5net-cfg-confirm')) return;
		var panel = this.configHost.querySelector('.h5net-modal-panel');
		if (!panel) return;
		var stay = E('button', {
			'class': 'cbi-button h5net-modal-stay', 'type': 'button', id: 'h5net-cfg-stay',
			'click': L.bind(this.hideConfigConfirm, this)
		}, _('继续编辑'));
		var discard = E('button', {
			'class': 'cbi-button h5net-modal-discard', 'type': 'button', id: 'h5net-cfg-discard',
			'click': L.bind(function(ev) {
				if (ev && ev.stopPropagation) ev.stopPropagation();
				this.hideConfigConfirm();
				this.closeConfig();
			}, this)
		}, _('放弃更改并关闭'));
		var confirm = E('div', {
			'class': 'h5net-modal-confirm', id: 'h5net-cfg-confirm',
			'click': function(ev) { ev.stopPropagation(); }
		}, [
			E('div', {
				'class': 'h5net-modal-confirm-box', role: 'alertdialog', 'aria-modal': 'true',
				'aria-labelledby': 'h5net-cfg-confirm-title',
				'click': function(ev) { ev.stopPropagation(); }
			}, [
				E('h3', { 'class': 'h5net-modal-confirm-title', id: 'h5net-cfg-confirm-title' }, _('有未保存的更改')),
				E('p', { 'class': 'h5net-modal-confirm-text' }, _('关闭后本次修改将丢失，是否继续？')),
				E('div', { 'class': 'h5net-modal-confirm-actions' }, [ stay, discard ])
			])
		]);
		panel.appendChild(confirm);
		try { stay.focus(); } catch (e) {}
	},

	hideConfigConfirm: function(ev) {
		if (ev && ev.stopPropagation) ev.stopPropagation();
		var el = document.getElementById('h5net-cfg-confirm');
		if (el && el.parentNode) el.parentNode.removeChild(el);
		var x = document.getElementById('h5net-cfg-x');
		if (x && x.focus) { try { x.focus(); } catch (e) {} }
	},

	closeConfig: function() {
		this.configToken = (this.configToken || 0) + 1;
		if (this.configHost && this.configHost.parentNode)
			this.configHost.parentNode.removeChild(this.configHost);
		this.configHost = null;
		this.configOpen = false;
		this.configSaving = false;
		this.configDirty = false;
		this.configFields = {};
		var btn = document.getElementById('h5net-config-open');
		if (btn && btn.focus) { try { btn.focus(); } catch (e) {} }
	},

	statusPanel: function(data) {
		data.mode = data.mode || 'wan_first';
		data.active4 = data.active4 || 'none';
		data.active6 = data.active6 || 'none';

		var split = data.split === '1';
		var busy = this.switchBusy(data);
		var message = this.statusMessage(data);

		var curWanDev = (this.deviceMap || {}).wan || '';
		var curModemDev = (this.deviceMap || {}).modem || '';
		var newWanDev = (this.pendingDeviceMap || {}).wan || curWanDev;
		var newModemDev = (this.pendingDeviceMap || {}).modem || curModemDev;
		var changed = this.pendingMode !== data.mode;
		var deviceChanged = curWanDev !== newWanDev || curModemDev !== newModemDev;
		var dirty = changed || deviceChanged;

		var loading = this.guardReady();
		var enabled = data.enabled === '1';
		var buttons = [];
		buttons.push(E('button', {
			'class': 'cbi-button h5net-config-open',
			'type': 'button',
			'id': 'h5net-config-open',
			'title': _('打开策略配置弹窗'),
			'click': L.bind(this.openConfig, this)
		}, _('配置')));
		// 总开关始终可用（disabled 时它正是重新开启的入口），用醒目配色区分状态。
		buttons.push(E('button', {
			'class': 'cbi-button h5net-toggle ' + (enabled ? 'h5net-switch-on' : 'h5net-switch-off'),
			'title': _('统一开启或关闭本插件；关闭时停止所有路由监管并恢复默认路由'),
			'disabled': (loading || this.applying) ? 'disabled' : null,
			'click': L.bind(this.toggleEnabled, this)
		}, enabled ? _('插件：已开启（点击关闭）') : _('插件：已关闭（点击开启）')));
		if (split) {
			buttons.push(E('button', {
				'class': 'cbi-button cbi-button-action',
				'disabled': (loading || this.applying || busy) ? 'disabled' : null,
				'click': L.bind(this.alignExits, this)
			}, _('⚡ 一键对齐双栈出口')));
		}
		buttons.push(E('button', {
			'class': 'cbi-button cbi-button-apply h5net-apply',
			'disabled': (loading || !dirty || this.applying || busy) ? 'disabled' : null,
			'click': L.bind(function() { this.applySelection(); }, this)
		}, busy ? _('切换执行中…') : (this.applying ? _('策略部署中…')
			: (loading ? _('加载中…') : _('保存并应用策略')))));

		// 切换进度卡片只在任务进行中或上次失败时出现。null 子节点在 LuCI 的 E() 里
		// 会被忽略，但显式过滤掉更清楚，也让离线的渲染检查工具不必特判。
		var sections = [
			this.styleNode(),
			this.exitCard(data),
			E('div', { 'class': message.cls }, message.text),
			this.switchPanel(data)
		].filter(function(node) { return node != null; });

		var syncText = busy ? _('切换进行中 · 可抢占') : (dirty ? _('有未应用的更改') : _('策略已同步'));
		var syncCls = 'h5net-sync' + ((dirty || busy) ? ' is-dirty' : '');
		var footChildren = [
			E('div', { 'class': 'h5net-footinfo' }, [
				this.metaBar(data),
				E('span', { 'class': syncCls }, syncText)
			])
		];
		if (busy) {
			footChildren.push(E('div', { 'class': 'h5net-priority-tip' },
				_('切换进行中：点击任一“仅用此出口”可立即抢占并独占该出口（最高优先级）。')));
		}
		footChildren.push(E('div', { 'class': 'h5net-buttons' }, buttons));

		return E('div', { 'class': 'h5net', id: 'h5net-status' }, sections.concat([
			E('div', { 'class': 'h5net-grid' }, [
				this.routeCard('wan', data),
				this.routeCard('modem', data)
			]),
			E('div', { 'class': 'h5net-foot' }, footChildren)
		]));
	},

	renderKey: function(data) {
		return [
			data.enabled, data.mode, data.split, data.active4, data.active6,
			data.egress4, data.egress6,
			data.watcher, data.watch_interval, data.health_check,
			data.wan_health, data.modem_health, data.daed_exit_state,
			data.wan_present, data.wan_available, data.wan_pending, data.wan_carrier,
			data.wan_up, data.wan6_up, data.wan4_ready, data.wan6_ready, data.wan_device,
			data.modem_present, data.modem_available, data.modem_pending, data.modem_carrier,
			data.modem_up, data.modem6_up, data.modem4_ready, data.modem6_ready, data.modem_device,
			// 运行面证据与映射来源、兜底列表：任何一项变化都应触发重绘。
			data.group_online_wan, data.group_online_modem,
			data.addr4_wan, data.addr6_wan, data.addr4_modem, data.addr6_modem,
			data.wan_device_source, data.modem_device_source,
			data.strict_dual_stack, data.probe_ok_threshold,
			data.switch_state, data.switch_busy, data.switch_target, data.switch_target_mode,
			data.switch_reason, data.switch_message, data.switch_elapsed, data.switch_phases,
			this.switchDismissed,
			this.pendingMode,
			(this.pendingDeviceMap || {}).wan,
			(this.pendingDeviceMap || {}).modem,
			(this.availableDevices || []).join(','),
			this.applying ? '1' : '0',
			this.applyingPriorityMode || '',
			this.deviceDirty ? '1' : '0',
			this.deviceMenu || '',
		].join('\u0001');
	},

	repaint: function(force) {
		var old = document.getElementById('h5net-status');
		if (!old) {
			// 数据比挂载还快（缓存命中时可能发生）：骨架还没进文档，先清掉渲染标记，
			// 下一次刷新会重新尝试替换，避免页面被永久留在骨架屏上。
			this.renderedKey = null;
			return;
		}
		// 骨架屏期间不换：此时字段还是空的，画正式面板会闪一下"无出口"红告警。
		if (!this.liveData || !this.statusReady) return;

		var key = this.renderKey(this.liveData);
		if (key === this.renderedKey && !force) return;

		// 骨架屏 -> 正式面板：结构不同但容器 id 相同，替换即可。
		// 数据来了却还在骨架上，说明上一次是空快照画的，必须强换。
		this.renderedKey = key;
		old.parentNode.replaceChild(this.statusPanel(this.liveData), old);
		this.syncMotionState();
	},

	// 标签页在后台时暂停 SVG 动效，避免看不见的页面持续消耗 CPU。
	syncMotionState: function() {
		if (typeof document === 'undefined') return;
		var root = document.getElementById('h5net-status');
		if (root && root.classList)
			root.classList.toggle('is-motion-paused', !!document.hidden);
	},

	// 只读 `status`。设备列表常年不变，没必要每 5 秒重新 exec 两个进程去取，
	// 它由 loadDeviceMapOnce() 在开局读一次、改动后再读。轮询因此从每次三个
	// 子进程降到一个，路由器 CPU 上的常驻开销明显下降。
	refreshStatus: function() {
		return this.statusCommand().then(L.bind(function(results) {
			var previous = (this.liveData || {}).switch_state;
			this.liveData = this.parseStatus(results);
			if (previous !== this.liveData.switch_state)
				this.switchDismissed = null;
			this.syncPollInterval();
			if (!this.applying) {
				if (!this.selecting)
					this.pendingMode = this.liveData.mode || 'wan_first';
				if (!this.deviceDirty) {
					var dm = this.deviceMap || {};
					this.pendingDeviceMap = { wan: dm.wan || '', modem: dm.modem || '' };
				}
			}
			this.statusReady = true;
			this.repaint(!this.deviceMenu);
		}, this)).catch(L.bind(function() {
			// 也把页面放出来：一次失败不该让用户永远停在骨架屏上。
			this.statusReady = true;
			this.repaint(!this.deviceMenu);
		}, this));
	},

	// 设备列表只在开局、以及接口映射写完之后读一次。
	loadDeviceMapOnce: function() {
		return this.loadDeviceMap().then(L.bind(function() {
			if (!this.applying && !this.deviceDirty) {
				var dm = this.deviceMap || {};
				this.pendingDeviceMap = { wan: dm.wan || '', modem: dm.modem || '' };
			}
			this.repaint();
		}, this)).catch(function() {});
	},

	loadingCard: function(name) {
		return E('article', { 'class': 'h5net-card loading' }, [
			E('div', { 'class': 'h5net-card-head' }, [
				E('b', {}, name),
				E('span', { 'class': 'h5net-sk' }, _('读取中…'))
			]),
			E('div', { 'class': 'h5net-card-body' },
				E('span', { 'class': 'h5net-sk' }, _('正在读取链路状态…')))
		]);
	},

	loadingPanel: function() {
		// 数据未到之前不允许操作：这些按钮的含义取决于当前出口是谁，在出口未知时
		// 放行会让用户基于过期状态发起一次切换。
		var wait = E('button', {
			'class': 'cbi-button cbi-button-apply',
			'disabled': 'disabled'
		}, _('加载中…'));

		return E('div', { 'class': 'h5net', id: 'h5net-status' }, [
			this.styleNode(),
			this.loadingHero(),
			E('div', { 'class': 'h5net-grid' }, [
				this.loadingCard(_('有线以太网 WAN')),
				this.loadingCard(_('5G 移动蜂窝模组'))
			]),
			E('div', { 'class': 'h5net-foot' }, [
				E('div', { 'class': 'h5net-buttons' }, [ wait ])
			])
		]);
	},

	render: function(res) {
		this.statusReady = false;
		this.liveData = this.parseStatus(res);
		this.liveData.mode = this.liveData.mode || 'wan_first';
		this.pendingMode = this.liveData.mode;
		this.selecting = false;
		this.applying = false;
		this.applyingPriorityMode = null;
		this.applyToken = 0;
		this.deviceDirty = false;
		this.deviceMenu = '';

		var dm = this.deviceMap || {};
		this.pendingDeviceMap = { wan: dm.wan || '', modem: dm.modem || '' };

		this.switchDismissed = null;
		this.configOpen = false;
		this.configHost = null;
		this.configLoading = false;
		this.configLoaded = null;
		this.configDraft = null;
		this.configDirty = false;
		this.configSaving = false;
		this.configSaved = false;
		this.configError = '';
		this.configMessage = '';
		this.configFields = {};
		this.renderedKey = this.renderKey(this.liveData);

		this.pollHandle = poll.add(L.bind(this.scheduledRefresh, this), this.pollInterval);
		this.bindVisibilityRefresh();
		this.syncMotionState();

		// 骨架屏先上屏，数据随后到。两条请求并行：状态决定主卡片，设备映射只影响
		// 接口下拉框，兜底候选只影响兜底面板，谁先回来谁先刷新，互不等待。
		this.refreshStatus();
		this.loadDeviceMapOnce();

		// 第一次进页面时数据还没回来：先给骨架屏，等 refreshStatus() 拿到数据后
		// 由 repaint() 整块换成正式面板。后续轮询不会再走这个分支。
		// 外层 shell 保持稳定：轮询重绘只替换 #h5net-status，打开的配置弹窗
		// 作为 shell 的兄弟节点不会被整块替换掉，草稿不会因后台刷新丢失。
		return E('div', { 'class': 'h5net-shell', id: 'h5net-shell' }, [
			this.statusReady ? this.statusPanel(this.liveData) : this.loadingPanel()
		]);
	}
});
