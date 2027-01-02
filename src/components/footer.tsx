import { Icon } from './icon.tsx';
import { BRAND, HOTLINE_HREF } from '../lib/brand.ts';
import { BrandLockup } from './brand-logo.tsx';
import { useLoad } from '../hooks/use-load.ts';
import { fetchNavInfo } from '../services/catalog.ts';
import type { NavInfo } from '../services/catalog.ts';
import { useShipping, mainOption } from '../lib/shipping.ts';
import { useBankTransfer } from '../lib/payment-methods.ts';
import { money } from '../lib/money.ts';

// Footer cửa hàng: 3 tầng
//  1. Dải cam kết (giao hàng · kiểm tra trước khi trả · bảo hiểm · hotline)
//  2. Thông tin doanh nghiệp + 4 cột liên kết + thanh toán
//  3. Dòng pháp lý (bản quyền, MST, điều khoản)
// Mọi liên kết đều trỏ tới trang có thật trong routes — không thêm nút mạng xã hội khi chưa có địa chỉ chính thức.

const PROMISES = [
  { icon: 'truck', title: 'Giao hàng toàn quốc', text: 'shipping' },
  { icon: 'package-check', title: 'Kiểm tra khi nhận', text: 'Xem túi gạo rồi mới thanh toán' },
  { icon: 'shield-check', title: 'Mua gạo tặng bảo hiểm', text: 'Mua từ 10kg · hiệu lực 01 tháng', href: '/bao-hiem' },
  { icon: 'phone', title: BRAND.hotline, text: BRAND.workHours, href: HOTLINE_HREF },
];

/** Cột "Mua gạo": danh mục đang có sản phẩm + Flash Sale khi có chương trình (giống menu chính). */
function shopLinks(nav: NavInfo | null): [string, string][] {
  if (!nav) return [['/tim-kiem', 'Tất cả sản phẩm']];
  const links: [string, string][] = nav.categories
    .filter((c) => (c.productCount || 0) > 0)
    .slice(0, 6)
    .map((c) => ['/danh-muc/' + c.slug, c.name] as [string, string]);
  if (nav.flash.live || nav.flash.upcoming) links.push(['/flash-sale', 'Flash Sale hôm nay']);
  links.push(['/tim-kiem', 'Tất cả sản phẩm']);
  return links;
}

const COLUMNS: { title: string; links: [string, string][] }[] = [
  {
    title: 'Hỗ trợ khách hàng',
    links: [
      ['/tro-giup', 'Trung tâm trợ giúp'],
      ['/don-hang', 'Tra cứu đơn hàng'],
      ['/yeu-cau-bao-gia', 'Mua sỉ – Yêu cầu báo giá'],
      ['/lien-he', 'Liên hệ & địa chỉ'],
    ],
  },
  {
    title: 'Chính sách',
    links: [
      ['/chinh-sach-thanh-toan', 'Chính sách thanh toán'],
      ['/chinh-sach-ve-gia', 'Chính sách về giá'],
      ['/chinh-sach-van-chuyen', 'Chính sách vận chuyển'],
      ['/chinh-sach-doi-tra', 'Đổi trả & hoàn tiền'],
      ['/chinh-sach-bao-mat', 'Bảo mật thông tin'],
      ['/giai-quyet-khieu-nai', 'Tiếp nhận & giải quyết khiếu nại'],
      ['/dieu-kien-cung-cap-hang-hoa', 'Điều kiện hạn chế cung cấp hàng hóa'],
      ['/quyen-va-nghia-vu-cac-ben', 'Quyền và nghĩa vụ các bên'],
    ],
  },
  {
    title: 'Về Việt Cam',
    links: [
      ['/gioi-thieu', 'Giới thiệu'],
      ['/chung-nhan', 'Chứng nhận & đối tác'],
      ['/dai-ly', 'Hệ thống đại lý'],
      ['/dang-ky-dai-ly', 'Đăng ký đại lý, nhà phân phối'],
      ['/dang-ky-cong-no', 'Đăng ký mua hàng công nợ'],
      ['/tin-tuc', 'Tin tức & kiến thức gạo'],
      ['/bao-hiem', 'Mua gạo tặng bảo hiểm'],
      ['/the-le-bao-hiem', 'Thể lệ chương trình'],
      ['/affiliate', 'Chương trình KOC'],
    ],
  },
];

export function Footer() {
  const bankOn = useBankTransfer();
  const year = new Date().getFullYear();
  const { data: nav } = useLoad<NavInfo>(() => fetchNavInfo(), []);
  const columns = [{ title: 'Mua gạo', links: shopLinks(nav) }, ...COLUMNS];
  // Dòng giao hàng lấy theo cấu hình Admin → Vận chuyển → Phí giao hàng.
  const ship = mainOption(useShipping());
  const shipText = ship ? ship.desc + (ship.freeFrom ? ' · miễn phí từ ' + money(ship.freeFrom) : '') : 'Giao tận nơi';
  return (
    <footer className="site-footer">
      <div className="footer-promises">
        <div className="container footer-promises-grid">
          {PROMISES.map((item) => {
            const body = (
              <>
                <span className="fp-ico">
                  <Icon name={item.icon} size={20} />
                </span>
                <span className="fp-text">
                  <b>{item.title}</b>
                  <small>{item.text === 'shipping' ? shipText : item.text}</small>
                </span>
              </>
            );
            return item.href ? (
              <a className="fp-item" href={item.href} key={item.title}>
                {body}
              </a>
            ) : (
              <div className="fp-item" key={item.title}>
                {body}
              </div>
            );
          })}
        </div>
      </div>

      <div className="container">
        <div className="footer-main">
          <div className="footer-brand">
            <BrandLockup size={40} />
            <p className="footer-about">
              Gạo do Việt Cam trực tiếp chọn lô, đóng túi và bán — một người bán, một chính sách, một đầu mối hỗ trợ.
            </p>
            <p className="footer-company">{BRAND.companyName}</p>
            <ul className="footer-contact">
              {BRAND.legalRepresentatives.length ? (
                <li>
                  <Icon name="user" size={15} />
                  <span>
                    <b>Người đại diện pháp luật</b>
                    {BRAND.legalRepresentatives.map((r) => (
                      <span className="footer-line" key={r.name}>{r.name} – {r.title}</span>
                    ))}
                  </span>
                </li>
              ) : null}
              <li>
                <Icon name="map-pin" size={15} />
                <span>
                  <b>{BRAND.officeLabel}</b>
                  {BRAND.addressLines[0]}, {BRAND.addressLines[1]}
                </span>
              </li>
              <li>
                <Icon name="map-pin" size={15} />
                <span>
                  <b>{BRAND.canThoLabel}</b>
                  {BRAND.canThoAddress}
                </span>
              </li>
              <li>
                <Icon name="building-2" size={15} />
                <span>
                  <b>{BRAND.companyLabel}</b>
                  {BRAND.companyAddressLines[0]}, {BRAND.companyAddressLines[1]}
                </span>
              </li>
              <li>
                <Icon name="receipt" size={15} />
                <span>
                  <b>Mã số thuế</b>
                  {BRAND.taxId}
                  {BRAND.taxIdIssuedDate ? <span className="footer-line">Ngày cấp: {BRAND.taxIdIssuedDate}</span> : null}
                  {BRAND.taxIdIssuedBy ? <span className="footer-line">Nơi cấp: {BRAND.taxIdIssuedBy}</span> : null}
                </span>
              </li>
              <li>
                <Icon name="mail" size={15} />
                <span>
                  <b>Email</b>
                  <a href={'mailto:' + BRAND.email}>{BRAND.email}</a>
                </span>
              </li>
            </ul>
          </div>

          {columns.map((col) => (
            <nav className="footer-col" key={col.title} aria-label={col.title}>
              <h4>{col.title}</h4>
              <ul>
                {col.links.map(([href, label]) => (
                  <li key={href}>
                    <a href={href}>{label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          <div className="footer-col footer-pay-col">
            <h4>Thanh toán</h4>
            <div className="footer-pay">
              <span>
                <Icon name="banknote" size={14} /> COD
              </span>
              {bankOn ? <span><Icon name="qr-code" size={14} /> VietQR</span> : null}
              {bankOn ? <span><Icon name="landmark" size={14} /> Chuyển khoản</span> : null}
            </div>
            <a className="footer-hotline" href={HOTLINE_HREF}>
              <small>Hotline đặt hàng</small>
              <b>{BRAND.hotline}</b>
            </a>
            <p className="footer-secure">
              <Icon name="lock" size={13} /> Thanh toán bảo mật, không lưu số thẻ
            </p>
          </div>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <span>
            © {year} {BRAND.name} — {BRAND.slogan}. MST {BRAND.taxId}.
          </span>
          <span className="footer-legal">
            <a href="/dieu-khoan-su-dung">Điều khoản sử dụng</a>
            <a href="/chinh-sach-bao-mat">Chính sách bảo mật</a>
            <a href="/chinh-sach-doi-tra">Đổi trả</a>
          </span>
        </div>
      </div>
    </footer>
  );
}
