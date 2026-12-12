import { Icon } from './icon.tsx';
import { BRAND, HOTLINE_HREF } from '../lib/brand.ts';
import { BrandLockup } from './brand-logo.tsx';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-top">
          <div className="footer-col footer-brand">
            <BrandLockup size={38} />
            <p>
              Cửa hàng gạo trực tuyến do Việt Cam trực tiếp vận hành: tự chọn lô gạo, tự đóng túi và bán — một người bán, một
              chính sách, một đầu mối hỗ trợ.
            </p>
            <p className="tiny">
              {BRAND.officeLabel}: {BRAND.addressLines[0]}, {BRAND.addressLines[1]}
              <br />
              {BRAND.companyLabel}: {BRAND.companyAddressLines[0]}, {BRAND.companyAddressLines[1]}
              <br />
              Mã số thuế: {BRAND.taxId}
              <br />
              Hotline: <a href={HOTLINE_HREF}>{BRAND.hotline}</a> · {BRAND.workHours}
              <br />
              Email: <a href={'mailto:' + BRAND.email}>{BRAND.email}</a>
            </p>
            <div className="footer-pay">
              <span>COD</span>
              <span>VietQR</span>
              <span>Chuyển khoản</span>
            </div>
          </div>

          <div className="footer-col">
            <h4>Mua gạo</h4>
            <ul>
              <li>
                <a href="#/danh-muc/gao-dac-san">Gạo đặc sản</a>
              </li>
              <li>
                <a href="#/danh-muc/gao-hang-ngay">Gạo hàng ngày</a>
              </li>
              <li>
                <a href="#/danh-muc/gao-lut-gao-mam">Gạo lứt &amp; Gạo mầm</a>
              </li>
              <li>
                <a href="#/danh-muc/gao-nep">Gạo nếp</a>
              </li>
              <li>
                <a href="#/danh-muc/combo-tiet-kiem">Combo tiết kiệm</a>
              </li>
              <li>
                <a href="#/flash-sale">Flash Sale hôm nay</a>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Hỗ trợ</h4>
            <ul>
              <li>
                <a href="#/trang/tro-giup">Trung tâm trợ giúp</a>
              </li>
              <li>
                <a href="#/trang/lien-he">Liên hệ &amp; địa chỉ</a>
              </li>
              <li>
                <a href="#/don-hang">Tra cứu đơn hàng</a>
              </li>
              <li>
                <a href="#/trang/van-chuyen">Chính sách vận chuyển</a>
              </li>
              <li>
                <a href="#/trang/doi-tra">Đổi trả &amp; hoàn tiền</a>
              </li>
              <li>
                <a href="#/trang/bao-mat">Bảo mật thông tin</a>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Về Việt Cam</h4>
            <ul>
              <li>
                <a href="#/trang/ve-chung-toi">Giới thiệu</a>
              </li>
              <li>
                <a href="#/trang/chuong-trinh-bao-hiem">Chương trình quyền lợi bảo hiểm</a>
              </li>
              <li>
                <a href="#/affiliate">Chương trình KOC</a>
              </li>
              <li>
                <a href="#/trang/dieu-khoan">Điều khoản sử dụng</a>
              </li>
              <li>
                <a href="#/quan-tri">Quản trị cửa hàng</a>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Thanh toán &amp; vận chuyển</h4>
            <ul>
              <li>Thanh toán khi nhận hàng (COD)</li>
              <li>Chuyển khoản / VietQR</li>
              <li>Giao 1–3 ngày toàn quốc</li>
              <li>Miễn phí vận chuyển đơn từ 500.000₫</li>
              <li>Kiểm tra túi gạo trước khi thanh toán</li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            © 2026 {BRAND.name} — {BRAND.slogan}. MST {BRAND.taxId} · Hotline {BRAND.hotline}.
          </span>
          <span className="bct">
            <Icon name="shield-check" size={14} />
            Thanh toán bảo mật, không lưu số thẻ
          </span>
        </div>
      </div>
    </footer>
  );
}
