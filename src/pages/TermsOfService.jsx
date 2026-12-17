import { Link } from "react-router-dom";
import { LegalLayout, legal } from "./LegalLayout.jsx";

export default function TermsOfService() {
  return (
    <LegalLayout>
      <h1 style={legal.h1}>Үйлчилгээний нөхцөл</h1>
      <div style={legal.sub}>Сүүлд шинэчилсэн: 2026 оны 12-р сар</div>

      <p style={legal.p}>
        CUPPA вебсайтыг (cuppa.mn) ашигласнаар та дараах нөхцлүүдийг
        зөвшөөрч байгаа болно.
      </p>

      <h2 style={legal.h2}>1. Үйлчилгээний тухай</h2>
      <p style={legal.p}>
        CUPPA нь кофе, цай болон кофе шопд холбогдох бүтээгдэхүүнийг
        онлайнаар захиалах боломж олгодог платформ юм.
      </p>

      <h2 style={legal.h2}>2. Захиалга өгөх</h2>
      <p style={legal.p}>
        Захиалга өгөхийн тулд бүртгэл үүсгэх, нэвтрэх шаардлагагүй — та зочноор шууд захиалж болно. Та өгсөн мэдээллийнхээ (нэр, утасны дугаар, хаяг) үнэн зөвийг хариуцна.
      </p>

      <h2 style={legal.h2}>3. Захиалга ба төлбөр</h2>
      <ul style={legal.ul}>
        <li style={legal.li}>Захиалга баталгаажсаны дараа бид уг захиалгыг боловсруулна</li>
        <li style={legal.li}>Барааны үнэ, нөөц тухайн үед харагдаж буй мэдээлэлд үндэслэнэ</li>
        <li style={legal.li}>Төлбөрийг QPay-ээр хийнэ</li>
      </ul>

      <h2 style={legal.h2}>4. Хүргэлт</h2>
      <p style={legal.p}>
        Хүргэлтийн ажилтан таны хаягаар очих үед таньд мэдэгдэнэ. Хаягийн буруу
        мэдээллээс үүдэх хүргэлтийн саатлыг бид хариуцахгүй.Хаягаа үнэн зөв оруулахыг анхаарна уу.
      </p>

      <h2 style={legal.h2}>5. Цуцлалт ба буцаалт</h2>
      <p style={legal.p}>
        CUPPA вебсайтаар (cuppa.mn) захиалсан барааг буцаах боломжгүй. Захиалгаа
        төлбөр баталгаажуулахын өмнө бараа, тоо хэмжээ, хэмжээсээ сайтар шалгаж
        үзнэ үү — худалдан авагч сонголтоо зөв хийх үүрэгтэй.
      </p>
      <p style={legal.p}>Баярлалаа!</p>

      <h2 style={legal.h2}>6. Хариуцлагын хязгаарлалт</h2>
      <p style={legal.p}>
        Бид үйлчилгээгээ тасралтгүй, алдаагүй байлгахыг хичээж ажиллаж байгаа боловч техникийн
        саатал гарч болзошгүйг анхаарна уу.
      </p>

      <h2 style={legal.h2}>7. Холбоо барих</h2>
      <p style={legal.p}>
        Хэрэв танд асуулт, санал хүсэлт байвал бидэнтэй холбоо барина уу:
      </p>
      <div style={legal.box}>
        <div style={legal.boxLabel}>Имэйл</div>
        <div style={legal.boxEmail}>cuppabrandmanager@gmail.com</div>
      </div>

      <div style={legal.links}>
        <Link to="/privacy" style={legal.link}>Нууцлалын бодлого</Link>
      </div>
    </LegalLayout>
  );
}
