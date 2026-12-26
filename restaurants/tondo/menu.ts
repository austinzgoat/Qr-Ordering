import type { Category, Menu, MenuItem, Option, OptionGroup, Text } from "../../shared/types.ts";

// Prices are in dong. Allergens here are typical for each dish: the restaurant must confirm them against its own recipes.

const t = (en: string, vi: string, ko: string): Text => ({ en, vi, ko });
const dish = (name: string) => `/tondo/dishes/${name}`;

const extra = (id: string, name: Text, price: number, food: Partial<Option> = {}): Option => ({
  id, name, price, image: `/tondo/toppings/${id}.webp`, layer: `/tondo/layers/${id}.webp`, ...food,
});

const groups: OptionGroup[] = [
  {
    id: "size", name: t("Size", "Cỡ bánh", "크기"), min: 1, max: 1, display: "segments", defaults: ["regular"],
    options: [
      { id: "regular", name: t("Regular, 25 cm", "Vừa, 25 cm", "레귤러, 25cm"), price: 0, diet: "vegan" },
      { id: "large", name: t("Large, 31 cm", "Lớn, 31 cm", "라지, 31cm"), price: 60_000, diet: "vegan" },
    ],
  },
  {
    id: "crust", name: t("Crust", "Đế bánh", "도우"), min: 1, max: 1, display: "list", defaults: ["classic"],
    options: [
      { id: "classic", name: t("Classic, puffy edge", "Truyền thống, viền phồng", "클래식, 도톰한 가장자리"), price: 0, diet: "vegan", allergens: ["gluten"] },
      { id: "thin", name: t("Thin and crisp", "Mỏng giòn", "얇고 바삭한 도우"), price: 0, diet: "vegan", allergens: ["gluten"] },
      { id: "stuffed", name: t("Cheese-stuffed edge", "Viền nhồi phô mai", "치즈 크러스트"), price: 45_000, diet: "vegetarian", allergens: ["gluten", "milk"] },
      { id: "gluten-free", name: t("Gluten-free", "Không gluten", "글루텐 프리"), price: 40_000, diet: "vegan" },
    ],
  },
  {
    id: "extras", name: t("Extra toppings", "Thêm topping", "토핑 추가"), min: 0, max: 6, display: "tiles", defaults: [],
    options: [
      extra("mozzarella", t("Mozzarella", "Phô mai mozzarella", "모차렐라"), 30_000, { diet: "vegetarian", allergens: ["milk"] }),
      extra("pepperoni", t("Pepperoni", "Pepperoni", "페퍼로니"), 35_000, { allergens: ["milk", "mustard"] }),
      extra("mushroom", t("Mushrooms", "Nấm", "버섯"), 25_000, { diet: "vegan" }),
      extra("olives", t("Black olives", "Ô liu đen", "블랙 올리브"), 25_000, { diet: "vegan" }),
      extra("onion", t("Red onion", "Hành tím", "적양파"), 15_000, { diet: "vegan" }),
      extra("peppers", t("Sweet peppers", "Ớt chuông", "파프리카"), 20_000, { diet: "vegan" }),
      extra("corn", t("Sweetcorn", "Bắp ngọt", "스위트콘"), 15_000, { diet: "vegan" }),
      extra("chilli", t("Fresh chilli", "Ớt tươi", "생고추"), 10_000, { diet: "vegan", spicy: true }),
      extra("pineapple", t("Pineapple", "Dứa", "파인애플"), 20_000, { diet: "vegan" }),
      extra("prawn", t("Prawns", "Tôm", "새우"), 50_000, { allergens: ["crustaceans"] }),
      extra("beef", t("Bulgogi beef", "Bò bulgogi", "불고기"), 50_000, { allergens: ["soy", "sesame"] }),
      extra("rocket", t("Rocket", "Rau rocket", "루꼴라"), 20_000, { diet: "vegan" }),
    ],
  },
  {
    id: "dips", name: t("Dips for the crust", "Sốt chấm viền bánh", "크러스트 디핑 소스"), min: 0, max: 3, display: "list", defaults: [],
    options: [
      { id: "garlic-mayo", name: t("Garlic mayo", "Mayonnaise tỏi", "갈릭 마요"), price: 15_000, diet: "vegetarian", allergens: ["egg", "mustard"] },
      { id: "hot-honey", name: t("Hot honey", "Mật ong cay", "핫 허니"), price: 15_000, diet: "vegetarian", spicy: true },
      { id: "tomato", name: t("Tomato and basil", "Cà chua húng tây", "토마토 바질"), price: 10_000, diet: "vegan" },
    ],
  },
  {
    id: "fries-dip", name: t("Dip", "Sốt chấm", "소스"), min: 1, max: 1, display: "list", defaults: ["ketchup"],
    options: [
      { id: "ketchup", name: t("Ketchup", "Tương cà", "케첩"), price: 0, diet: "vegan" },
      { id: "garlic-mayo", name: t("Garlic mayo", "Mayonnaise tỏi", "갈릭 마요"), price: 10_000, diet: "vegetarian", allergens: ["egg", "mustard"] },
      { id: "none", name: t("No dip", "Không sốt", "소스 없이"), price: 0, diet: "vegan" },
    ],
  },
  {
    id: "bread", name: t("Add bread", "Thêm bánh mì", "빵 추가"), min: 0, max: 1, display: "list", defaults: [],
    options: [{ id: "focaccia", name: t("Warm focaccia", "Bánh focaccia nóng", "따뜻한 포카치아"), price: 35_000, diet: "vegan", allergens: ["gluten"] }],
  },
  {
    id: "scoops", name: t("Scoops", "Vị kem", "맛 선택"), min: 1, max: 3, display: "list", defaults: ["strawberry", "pistachio", "vanilla"],
    hint: t("Choose up to 3.", "Chọn tối đa 3 vị.", "최대 3가지."),
    options: [
      { id: "strawberry", name: t("Strawberry", "Dâu", "딸기"), price: 0, diet: "vegetarian", allergens: ["milk"] },
      { id: "pistachio", name: t("Pistachio", "Hạt dẻ cười", "피스타치오"), price: 0, diet: "vegetarian", allergens: ["milk", "nuts"] },
      { id: "vanilla", name: t("Vanilla", "Vani", "바닐라"), price: 0, diet: "vegetarian", allergens: ["milk", "egg"] },
      { id: "lemon-sorbet", name: t("Lemon sorbet", "Sorbet chanh vàng", "레몬 소르베"), price: 0, diet: "vegan" },
      { id: "chocolate-sorbet", name: t("Dark chocolate sorbet", "Sorbet sô cô la đen", "다크 초콜릿 소르베"), price: 0, diet: "vegan" },
    ],
  },
  {
    id: "ice-cream", name: t("On the side", "Ăn kèm", "곁들임"), min: 0, max: 1, display: "list", defaults: [],
    options: [{ id: "vanilla", name: t("Scoop of vanilla gelato", "Một viên kem vani", "바닐라 젤라토 한 스쿱"), price: 35_000, diet: "vegetarian", allergens: ["milk", "egg"] }],
  },
  {
    id: "ice", name: t("Ice", "Đá", "얼음"), min: 1, max: 1, display: "segments", defaults: ["normal"],
    options: [
      { id: "normal", name: t("Normal", "Bình thường", "보통"), price: 0, diet: "vegan" },
      { id: "less", name: t("Less", "Ít đá", "적게"), price: 0, diet: "vegan" },
      { id: "none", name: t("None", "Không đá", "없이"), price: 0, diet: "vegan" },
    ],
  },
  {
    id: "sweetness", name: t("Sweetness", "Độ ngọt", "당도"), min: 1, max: 1, display: "segments", defaults: ["normal"],
    options: [
      { id: "normal", name: t("Normal", "Bình thường", "보통"), price: 0, diet: "vegan" },
      { id: "less", name: t("Less sweet", "Ít ngọt", "덜 달게"), price: 0, diet: "vegan" },
    ],
  },
  {
    id: "water-type", name: t("Type", "Loại", "종류"), min: 1, max: 1, display: "segments", defaults: ["sparkling"],
    options: [
      { id: "sparkling", name: t("Sparkling", "Có ga", "탄산수"), price: 0, diet: "vegan" },
      { id: "still", name: t("Still", "Không ga", "생수"), price: 0, diet: "vegan" },
    ],
  },
  {
    id: "milk", name: t("Milk", "Sữa", "우유"), min: 1, max: 1, display: "list", defaults: ["dairy"],
    options: [
      { id: "dairy", name: t("Whole milk", "Sữa tươi", "일반 우유"), price: 0, diet: "vegetarian", allergens: ["milk"] },
      { id: "oat", name: t("Oat", "Sữa yến mạch", "귀리 우유"), price: 15_000, diet: "vegan", allergens: ["gluten"] },
      { id: "soy", name: t("Soy", "Sữa đậu nành", "두유"), price: 10_000, diet: "vegan", allergens: ["soy"] },
    ],
  },
  {
    id: "shot", name: t("Make it stronger", "Đậm hơn", "더 진하게"), min: 0, max: 1, display: "list", defaults: [],
    options: [{ id: "extra", name: t("Extra shot of espresso", "Thêm một shot espresso", "에스프레소 샷 추가"), price: 15_000, diet: "vegan" }],
  },
];

const COFFEE = t("coffee", "cà phê", "커피");
const PIZZA = ["size", "crust", "extras", "dips"];

const items: MenuItem[] = [
  {
    id: "margherita", name: t("Margherita", "Margherita", "마르게리타"), price: 159_000, image: dish("margherita"), groups: PIZZA,
    description: t("Tomato, fresh mozzarella and basil leaves.", "Sốt cà chua, mozzarella tươi và lá húng tây.", "토마토소스, 생모차렐라, 바질 잎."),
    diet: "vegetarian", allergens: ["milk"],
  },
  {
    id: "pepperoni", name: t("Pepperoni", "Pepperoni", "페퍼로니"), price: 189_000, image: dish("pepperoni"), groups: PIZZA,
    description: t("Tomato, melted mozzarella and crisp pepperoni.", "Sốt cà chua, mozzarella tan chảy và pepperoni giòn.", "토마토소스, 녹인 모차렐라, 바삭한 페퍼로니."),
    allergens: ["milk", "mustard"],
  },
  {
    id: "mushroom", name: t("Mushroom and thyme", "Nấm và cỏ xạ hương", "버섯 타임"), price: 179_000, image: dish("mushroom"), groups: PIZZA,
    description: t("White base, roasted mushrooms and thyme.", "Sốt kem trắng, nấm nướng và cỏ xạ hương.", "화이트소스, 구운 버섯, 타임."),
    diet: "vegetarian", allergens: ["milk"],
  },
  {
    id: "hot-honey", name: t("Hot honey salami", "Salami mật ong cay", "핫 허니 살라미"), price: 199_000, image: dish("hot-honey"), groups: PIZZA,
    description: t("Spicy salami, red chilli and a touch of honey.", "Salami cay, ớt đỏ và chút mật ong.", "매콤한 살라미, 홍고추, 꿀 한 방울."),
    spicy: true, allergens: ["milk", "mustard"],
  },
  {
    id: "marinara", name: t("Garden marinara", "Marinara rau vườn", "가든 마리나라"), price: 149_000, image: dish("marinara"), groups: PIZZA,
    description: t("Tomato, olives, garlic and basil. No cheese.", "Cà chua, ô liu, tỏi và húng tây. Không phô mai.", "토마토, 올리브, 마늘, 바질. 치즈 없음."),
    diet: "vegan", allergens: [],
  },
  {
    id: "four-cheese", name: t("Four cheese", "Bốn loại phô mai", "콰트로 치즈"), price: 209_000, image: dish("four-cheese"), groups: PIZZA,
    description: t("Mozzarella, gorgonzola, fontina and parmesan.", "Mozzarella, gorgonzola, fontina và parmesan.", "모차렐라, 고르곤졸라, 폰티나, 파르메산."),
    allergens: ["milk", "egg"],
  },
  {
    id: "prawn", name: t("Prawn and chilli", "Tôm và ớt", "새우 칠리"), price: 219_000, image: dish("prawn"), groups: PIZZA,
    description: t("Juicy prawns, red chilli and parsley.", "Tôm mọng, ớt đỏ và mùi tây.", "탱글한 새우, 홍고추, 파슬리."),
    spicy: true, allergens: ["milk", "crustaceans"],
  },
  {
    id: "bulgogi", name: t("Bulgogi", "Bulgogi", "불고기"), price: 209_000, image: dish("bulgogi"), groups: PIZZA,
    description: t("Sweet soy beef, red onion and spring onion.", "Bò ướp xì dầu ngọt, hành tím và hành lá.", "달콤한 간장 소고기, 적양파, 대파."),
    allergens: ["milk", "soy", "sesame"],
  },

  {
    id: "focaccia", name: t("Rosemary focaccia", "Focaccia hương thảo", "로즈메리 포카치아"), price: 69_000, image: dish("focaccia"), groups: [],
    description: t("Oven-warm bread, olive oil and sea salt.", "Bánh mì nóng, dầu ô liu và muối biển.", "갓 구운 빵, 올리브유, 천일염."),
    diet: "vegan", allergens: ["gluten"],
  },
  {
    id: "fries", name: t("Skin-on fries", "Khoai tây chiên", "감자튀김"), price: 59_000, image: dish("fries"), groups: ["fries-dip"],
    description: t("Thick, golden and salted.", "Cọng to, vàng giòn, rắc muối.", "도톰하고 노릇한 감자."),
    diet: "vegan", allergens: [],
  },
  {
    id: "arancini", name: t("Arancini", "Cơm viên arancini", "아란치니"), price: 89_000, image: dish("arancini"), groups: [],
    description: t("Four crisp risotto balls with tomato dip.", "Bốn viên cơm risotto giòn, kèm sốt cà chua.", "바삭한 리소토 볼 4개, 토마토소스."),
    diet: "vegetarian", allergens: ["gluten", "milk", "egg"],
  },
  {
    id: "meatballs", name: t("Baked meatballs", "Thịt viên nướng", "오븐 미트볼"), price: 119_000, image: dish("meatballs"), groups: ["bread"],
    description: t("Beef and pork in slow-cooked tomato sauce.", "Thịt bò và heo trong sốt cà chua nấu chậm.", "소고기와 돼지고기, 푹 끓인 토마토소스."),
    allergens: ["gluten", "milk", "egg"],
  },
  {
    id: "caprese", name: t("Caprese", "Salad caprese", "카프레제"), price: 109_000, image: dish("caprese"), groups: [],
    description: t("Ripe tomato, mozzarella, basil and olive oil.", "Cà chua chín, mozzarella, húng tây và dầu ô liu.", "잘 익은 토마토, 모차렐라, 바질, 올리브유."),
    diet: "vegetarian", allergens: ["milk"],
  },
  {
    id: "salad", name: t("Rocket salad", "Salad rau rocket", "루꼴라 샐러드"), price: 89_000, image: dish("salad"), groups: [],
    description: t("Rocket, cherry tomatoes and shaved parmesan.", "Rau rocket, cà chua bi và parmesan bào.", "루꼴라, 방울토마토, 파르메산."),
    allergens: ["milk", "mustard"],
  },

  {
    id: "tiramisu", name: t("Tiramisu", "Tiramisu", "티라미수"), price: 89_000, image: dish("tiramisu"), groups: [],
    description: t("Coffee-soaked sponge, mascarpone and cocoa.", "Bánh thấm cà phê, mascarpone và ca cao.", "커피에 적신 시트, 마스카포네, 코코아."),
    diet: "vegetarian", allergens: ["gluten", "milk", "egg"],
  },
  {
    id: "panna-cotta", name: t("Panna cotta", "Panna cotta", "판나코타"), price: 79_000, image: dish("panna-cotta"), groups: [],
    description: t("Set vanilla cream with raspberry sauce.", "Kem vani đông với sốt phúc bồn tử.", "바닐라 크림과 라즈베리 소스."),
    allergens: ["milk"],
  },
  {
    id: "lava-cake", name: t("Chocolate lava cake", "Bánh lava sô cô la", "초콜릿 라바 케이크"), price: 95_000, image: dish("lava-cake"), groups: ["ice-cream"],
    description: t("Warm cake with a melting middle.", "Bánh nóng với nhân sô cô la tan chảy.", "속이 흘러내리는 따뜻한 케이크."),
    diet: "vegetarian", allergens: ["gluten", "milk", "egg", "soy"],
  },
  {
    id: "gelato", name: t("Gelato", "Kem gelato", "젤라토"), price: 75_000, image: dish("gelato"), groups: ["scoops"],
    description: t("Three scoops, made in our kitchen.", "Ba viên kem làm tại bếp.", "주방에서 직접 만든 세 스쿱."),
    diet: "vegan", allergens: ["gluten"],
  },

  {
    id: "cola", name: t("Cola", "Cola", "콜라"), price: 29_000, image: dish("cola"), groups: ["ice"],
    description: t("Chilled, with a slice of lemon.", "Ướp lạnh, kèm lát chanh vàng.", "시원하게, 레몬 한 조각과 함께."),
    diet: "vegan", allergens: [],
  },
  {
    id: "lemonade", name: t("Basil lemonade", "Nước chanh húng tây", "바질 레모네이드"), price: 55_000, image: dish("lemonade"), groups: ["ice", "sweetness"],
    description: t("Fresh lemon pressed to order.", "Chanh vàng tươi vắt tại chỗ.", "주문 즉시 짜는 생레몬."),
    diet: "vegan", allergens: [],
  },
  {
    id: "peach-tea", name: t("Peach iced tea", "Trà đào", "복숭아 아이스티"), price: 49_000, image: dish("peach-tea"), groups: ["ice", "sweetness"],
    description: t("Black tea with peach slices.", "Trà đen với lát đào.", "홍차와 복숭아 슬라이스."),
    diet: "vegan", allergens: [],
  },
  {
    id: "water", name: t("Mineral water", "Nước khoáng", "미네랄 워터"), price: 35_000, image: dish("water"), groups: ["water-type"],
    description: t("500 ml glass bottle.", "Chai thủy tinh 500 ml.", "유리병 500ml."),
    diet: "vegan", allergens: [],
  },
  {
    id: "espresso", name: t("Espresso", "Espresso", "에스프레소"), price: 45_000, image: dish("espresso"), groups: ["shot"], keywords: COFFEE,
    description: t("Short, dark and strong.", "Ngắn, đậm và mạnh.", "짧고 진하고 강하게."),
    diet: "vegan", allergens: [],
  },
  {
    id: "cappuccino", name: t("Cappuccino", "Cappuccino", "카푸치노"), price: 59_000, image: dish("cappuccino"), groups: ["milk", "shot"], keywords: COFFEE,
    description: t("Espresso under thick, silky foam.", "Espresso dưới lớp bọt sữa mịn.", "에스프레소 위 부드러운 우유 거품."),
    diet: "vegan", allergens: [],
  },
  {
    id: "iced-latte", name: t("Iced latte", "Latte đá", "아이스 라테"), price: 59_000, image: dish("iced-latte"), groups: ["milk", "ice", "shot"], keywords: COFFEE,
    description: t("Espresso poured over cold milk.", "Espresso rót trên sữa lạnh.", "차가운 우유 위 에스프레소."),
    diet: "vegan", allergens: [],
  },
  {
    id: "jasmine-tea", name: t("Jasmine tea", "Trà hoa nhài", "재스민차"), price: 39_000, image: dish("jasmine-tea"), groups: [],
    description: t("Green tea scented with jasmine flowers.", "Trà xanh ướp hoa nhài.", "재스민 꽃향을 입힌 녹차."),
    diet: "vegan", allergens: [],
  },
];

const categories: Category[] = [
  { id: "pizza", name: t("Pizza", "Pizza", "피자"), items: ["margherita", "pepperoni", "mushroom", "hot-honey", "marinara", "four-cheese", "prawn", "bulgogi"] },
  { id: "sides", name: t("Sides", "Món phụ", "사이드"), items: ["focaccia", "fries", "arancini", "meatballs", "caprese", "salad"] },
  { id: "dessert", name: t("Dessert", "Tráng miệng", "디저트"), items: ["tiramisu", "panna-cotta", "lava-cake", "gelato"] },
  { id: "drinks", name: t("Drinks", "Đồ uống", "음료"), items: ["cola", "lemonade", "peach-tea", "water", "espresso", "cappuccino", "iced-latte", "jasmine-tea"] },
];

// Options above only name the allergens they add. The rest have been looked at too, so they say so.
const checked = (option: Option): Option => ({ ...option, allergens: option.allergens ?? [] });

export const menu: Menu = {
  categories,
  items: Object.fromEntries(items.map((item) => [item.id, item])),
  groups: Object.fromEntries(groups.map((group) => [group.id, { ...group, options: group.options.map(checked) }])),
};
