#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work_dir="${RUNNER_TEMP:-/tmp}/h5000m-netmode-sdk"
output_dir="${repo_dir}/dist-release"
base_url="https://downloads.openwrt.org/snapshots/targets/mediatek/filogic"

mkdir -p "${work_dir}" "${output_dir}"
find "${output_dir}" -mindepth 1 -maxdepth 1 -delete

# Rebuild the backend from src/ before anything is packaged.
#
# root/usr/sbin/h5000m-netmode* is committed to the repo because the OpenWrt
# buildroot has no Rust toolchain, which makes it the package's weakest link: a
# src/ change that never reaches those binaries produces an installable package
# with old behaviour and no warning anywhere. Compiling here - before the SDK
# tarball is even downloaded - means every published package carries a backend
# that was built from this exact tree, and the drift only remains in git where
# CI reports it.
if [ "${H5000M_SKIP_RUST_BUILD:-0}" != "1" ]; then
	( cd "${repo_dir}" && bash scripts/build-rust.sh )
fi

# Gate before anything is downloaded.  po2lmo deletes its own output when no entry
# survives it (every msgstr equal to its msgid), so the i18n package is built
# successfully, installs successfully, and translates nothing: the plugin keeps
# rendering English strings in a Chinese UI.  v1.6.0 shipped exactly that - the
# released luci-i18n-h5000m-netmode-zh-cn apk contained no .lmo at all.  Failing
# here costs a second; failing after the SDK build costs five minutes and a release.
( cd "${repo_dir}" && python3 tools/check_catalog.py --self-test && python3 tools/check_catalog.py )
( cd "${repo_dir}" && python3 tools/sync_view_stamp.py --check )

cd "${work_dir}"
curl -fsSLO "${base_url}/sha256sums"
archive="$(awk '/openwrt-sdk-.*Linux-x86_64\.tar\.zst$/ { print $2; exit }' sha256sums | sed 's/^\*//')"
test -n "${archive}"
# Reuse a previously downloaded SDK when it still matches the published
# sha256: the archive is ~250 MB and a retried run (missing dependency,
# transient feed failure) should not pay for it again. Extraction always
# re-runs so the SDK tree stays clean.
if [ -f "${archive}" ] && grep "[ *]${archive}\$" sha256sums | sha256sum -c - >/dev/null 2>&1; then
	echo "reusing cached ${archive}"
else
	curl -fL --retry 5 "${base_url}/${archive}" -o "${archive}"
	grep "[ *]${archive}\$" sha256sums | sha256sum -c -
fi
tar --zstd -xf "${archive}"
sdk_dir="$(find "${work_dir}" -maxdepth 1 -type d -name 'openwrt-sdk-*' | head -n 1)"
test -n "${sdk_dir}"

# The SDK tarball ships staging_dir/host/bin entries as symlinks into the
# packer's own filesystem (/usr/bin/gcc on the OpenWrt build server), so on
# any other host they dangle and host builds die with "gcc: No such file
# or directory". Re-point every dangling symlink at the local tool of the
# same name; candidates not installed locally are left dangling and will
# fail loudly if actually needed.
while IFS= read -r link; do
	name="$(basename "${link}")"
	for cand in "/usr/bin/${name}" "/usr/sbin/${name}"; do
		if [ -e "${cand}" ]; then
			ln -sfn "${cand}" "${link}"
			break
		fi
	done
done < <(find "${sdk_dir}/staging_dir/host/bin" -maxdepth 1 -xtype l)

# The video feed is hosted on github.com, which is unreachable from some
# build hosts (mainland CN clouds); nothing in this package needs it, and
# `feeds update -a` treats a failed clone as fatal under set -e. Drop the
# entry after extraction instead of failing the whole release.
sed -i '/src-git.*video/d' "${sdk_dir}/feeds.conf.default" 2>/dev/null || true

cd "${sdk_dir}"
./scripts/feeds update -a
./scripts/feeds install luci-base

# 关闭 LuCI 的 JS 压缩。
#
# luci.mk 按 CONFIG_LUCI_JSMIN 决定是否对 htdocs/**/*.js 调用 jsmin,而该开关在
# luci-base 的 Kconfig 里 default y,所以发布包里的 netmode.js 一直是压缩产物:
# 设备上 45124 字节 / 123 行,仓库源码 66876 字节 / 1298 行。两者 md5 天然不等,
# 线上排障时没法用 diff 直接比对源码,热更与回滚也只能重新打包。
# 关掉之后包内 js 与源码逐字节一致,代价是包体积增加约 22 KB。
# .config 里的 CONFIG_LUCI_JSMIN 之外这里再关一次 LUCI_MINIFY_JS:后者决定 JsMin
# 宏的展开,两个开关任一失效都不至于让压缩悄悄回来。
sed -i 's/^LUCI_MINIFY_JS?=1/LUCI_MINIFY_JS:=0/' feeds/luci/luci.mk
grep -q '^LUCI_MINIFY_JS:=0' feeds/luci/luci.mk || {
	echo "::error::failed to disable LUCI_MINIFY_JS in feeds/luci/luci.mk"
	exit 1
}

perl -0pi -e 's/(config ALL\n\s+bool "Select all userspace packages by default"\n\s+default )y/${1}n/' Config.in
perl -0pi -e 's/(config TARGET_MULTI_PROFILE\n\s+bool\n\s+default )y/${1}n/; s/(config TARGET_ALL_PROFILES\n\s+bool\n\s+default )y/${1}n/; s/(config TARGET_DEVICE_mediatek_filogic_DEVICE_[^\n]+\n\s+bool\n\s+default )y/${1}n/g' Config-build.in
sed -i 's/^[[:space:]]*default m$/\tdefault n/' Config-build.in

mkdir -p package/h5000m-custom
# Exclude the Rust crate: the OpenWrt buildroot has no Rust toolchain, the
# package ships the prebuilt static ELF under root/usr/sbin, and shipping src/
# into the SDK actively breaks the build - luci.mk enables its compiled-source
# path whenever a src/ directory exists (Package/install then runs
# Build/Install/Default, i.e. `make -C <build_dir> install`), and a Cargo
# project has no such rule ("No rule to make target 'install'").
rsync -a --exclude '.git/' --exclude '.github/' --exclude 'scripts/' --exclude 'dist-release/' \
	--exclude 'src/' --exclude 'Cargo.toml' --exclude 'Cargo.lock' \
	"${repo_dir}/" package/h5000m-custom/luci-app-h5000m-netmode/
# Gate before the SDK build: src/ must not have leaked into the package tree.
if [ -e package/h5000m-custom/luci-app-h5000m-netmode/src ] ||
   [ -e package/h5000m-custom/luci-app-h5000m-netmode/Cargo.toml ]; then
	echo "::error::Rust crate leaked into the SDK package tree; luci.mk would run 'make install' on it"
	exit 1
fi
cat > .config <<'EOF'
CONFIG_TARGET_mediatek=y
CONFIG_TARGET_mediatek_filogic=y
# CONFIG_ALL is not set
# CONFIG_ALL_KMODS is not set
# CONFIG_ALL_NONSHARED is not set
CONFIG_PACKAGE_luci-app-h5000m-netmode=m
CONFIG_LUCI_LANG_zh_Hans=y
# 包内 js 与仓库源码逐字节一致,便于比对线上文件、热更与回滚。
# CONFIG_LUCI_JSMIN is not set
# 本包没有 .css 与 .ut 资源,关闭后不再构建 csstidy/ucode 的 host 工具链。
# csstidy 的源码托管在 github.com,在无 GitHub 连通性的构建主机上下载
# 失败会拖垮整个 release 构建。
# CONFIG_LUCI_CSSTIDY is not set
# CONFIG_LUCI_UTMIN is not set
EOF
make defconfig
make package/h5000m-custom/luci-app-h5000m-netmode/compile -j"$(nproc)" V=s

find bin -type f \( -name 'luci-app-h5000m-netmode-*.apk' -o -name 'luci-app-h5000m-netmode_*.ipk' -o -name 'luci-i18n-h5000m-netmode-zh-cn-*.apk' -o -name 'luci-i18n-h5000m-netmode-zh-cn_*.ipk' \) -exec cp -f {} "${output_dir}/" \;
test "$(find "${output_dir}" -type f \( -name '*.apk' -o -name '*.ipk' \) | wc -l)" -ge 2

# 断言:将被写进包的 netmode.js 与仓库源码逐字节一致,证明 JS 压缩确实关掉了。
#
# "关了开关"和"产物里真的没压缩"是两件事:luci.mk 的开关名、默认值或调用点都
# 可能随上游变化,而压缩后的文件照样能装、能跑,页面上看不出任何异常——只有把
# 字节拿出来比对才能发现。压缩版 122 行 / 45124 字节、未压缩 1083 行 / 49765
# 字节,一行 cmp 就能判死。
#
# 比对点选在 build_dir 里的 .pkgdir 暂存目录,而不是去解最终的 .apk:
#
#   luci.mk 的 Build/Install 把 htdocs/* 拷进
#     build_dir/target-*/luci-app-h5000m-netmode/.pkgdir/luci-app-h5000m-netmode/www/
#   紧接着在同一路径上展开 JsMin,CSS 走 csstidy、JS 走 jsmin,就地覆盖。
#   所以"压缩是否发生"在这个目录里已经完全定形——它就是被 mkpkg 收进包的
#   那份内容,只是还没被压缩存档。同级的 ipkg-all 在收尾时会被 make 清掉,
#   .pkgdir 被显式保留(-not -name '.pkgdir'),是稳定的观察点。
#
#   反过来解 .apk 是不稳的:OpenWrt 25.x 起 apk-tools 3 的容器格式换成了
#   ADB.pckg(魔数 "ADBd"),既不是 tar 也不是 gzip 流,每段独立压缩、偏移由
#   索引表记录。按格式手工解析会跟着 apk-tools 版本漂移,一个上游改动就让整个
#   发布流程红掉——那正是这次 v1.6.3 构建失败的根因(旧断言 tar -xzf 一个
#   非 gzip 文件,报 "gzip: stdin: not in gzip format")。
#
#   .pkgdir 是 make 自己的中间产物,路径由 luci.mk 决定,跟打包器格式无关。
assert_js_unminified() {
	local src_js rel_js packed total_src found_any
	# 检查仓库里所有 netmode*.js：规范源文件 + 带版本缓存戳的菜单入口。
	local src_files=("${repo_dir}"/htdocs/luci-static/resources/view/h5000m/netmode*.js)
	for src_js in "${src_files[@]}"; do
		[ -f "${src_js}" ] || {
			echo "::error::source ${src_js} is missing"; return 1; }
		rel_js="www/luci-static/resources/view/h5000m/$(basename "${src_js}")"
		local found_this=0
		for packed in $(find "${sdk_dir}/build_dir" -path "*/luci-app-h5000m-netmode/.pkgdir/*/${rel_js}" 2>/dev/null); do
			found_this=1
			echo "checking ${packed}"
			if ! cmp -s "${src_js}" "${packed}"; then
				echo "::error::staged ${rel_js} differs from the source - JS minification is back on"
				echo "  source: $(wc -c < "${src_js}") bytes / $(wc -l < "${src_js}") lines"
				echo "  staged: $(wc -c < "${packed}") bytes / $(wc -l < "${packed}") lines"
				return 1
			fi
		done
		if [ "${found_this}" -eq 0 ]; then
			echo "::error::no staged ${rel_js} found under build_dir/*/luci-app-h5000m-netmode/.pkgdir/"
			echo "  the luci.mk staging layout changed; this assertion needs updating"
			return 1
		fi
		echo "$(basename "${src_js}") is staged unminified ($(wc -c < "${src_js}") bytes)"
	done
	return 0
}

assert_js_unminified

cp public-key.pem "${output_dir}/openwrt-sdk-build.pem"
(cd "${output_dir}" && find . -maxdepth 1 -type f \( -name '*.apk' -o -name '*.ipk' -o -name 'openwrt-sdk-build.pem' \) -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
