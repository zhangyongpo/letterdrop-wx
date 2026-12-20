// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// data/words_pep.js
// 人教 PEP（2024 修订版）六册单词表，按单元整理，含中文释义。
// 词表来源：pinyingezi.cn 同步词表页（逐单元抓取，共 737 词），单元英文名取自人教社官网目录页。
// 注意：五下 / 六下新版（2027 春起陆续启用）尚未公布，暂未收录；网上流传的两册词表均为 2013 旧版，
//       与本文件的 2024 体系不是同一套，切勿直接并入。
// 含空格的短语（如 good morning）不参与逐字母拼写，由 game.js 过滤，但释义保留供查词。

const BOOKS_PEP = {};

const PEP_P3_U1 = [
  { en: 'name', cn: '名字' }, { en: 'nice', cn: '令人愉快的；友好的' }, { en: 'ear', cn: '耳朵' },
  { en: 'hand', cn: '手' }, { en: 'eye', cn: '眼睛' }, { en: 'mouth', cn: '嘴' },
  { en: 'arm', cn: '胳膊' }, { en: 'can', cn: '可以' }, { en: 'share', cn: '分享' },
  { en: 'smile', cn: '微笑；笑' }, { en: 'listen', cn: '听；倾听' }, { en: 'help', cn: '帮助' },
  { en: 'say', cn: '说；讲' }, { en: 'and', cn: '和；与' }, { en: 'goodbye', cn: '再见' },
  { en: 'toy', cn: '玩具' }, { en: 'friend', cn: '朋友' }, { en: 'good', cn: '好的' }
];

const PEP_P3_U2 = [
  { en: 'mum', cn: '(口语)妈妈' }, { en: 'dad', cn: '(口语)爸爸；爹爹' }, { en: 'grandma', cn: '奶奶；姥姥' },
  { en: 'grandpa', cn: '爷爷；姥爷' }, { en: 'grandfather', cn: '(外)祖父；爷爷；姥爷；外公' },
  { en: 'grandmother', cn: '(外)祖母；奶奶；姥姥；外婆' }, { en: 'mother', cn: '母亲；妈妈' },
  { en: 'father', cn: '父亲；爸爸' }, { en: 'me', cn: '我' }, { en: 'sister', cn: '姐；妹' },
  { en: 'family', cn: '家；家庭' }, { en: 'have', cn: '有' }, { en: 'big', cn: '大的' },
  { en: 'cousin', cn: '堂（表）兄弟；堂（表）姐妹' }, { en: 'brother', cn: '哥；弟' }, { en: 'baby', cn: '婴儿' },
  { en: 'uncle', cn: '伯父；叔父；舅父；姑父；姨父' }, { en: 'aunt', cn: '伯母；婶母；舅母；姑母；姨母' },
  { en: 'some', cn: '一些' }, { en: 'small', cn: '小的' }
];

const PEP_P3_U3 = [
  { en: 'like', cn: '喜欢' }, { en: 'dog', cn: '狗' }, { en: 'pet', cn: '宠物' },
  { en: 'cat', cn: '猫' }, { en: 'fish', cn: '鱼；鱼肉' }, { en: 'bird', cn: '鸟' },
  { en: 'rabbit', cn: '兔' }, { en: 'go', cn: '去；走' }, { en: 'zoo', cn: '动物园' },
  { en: 'fox', cn: '狐狸' }, { en: 'Miss', cn: '(学生对女教师的称呼)老师；女士' }, { en: 'panda', cn: '大熊猫' },
  { en: 'red panda', cn: '小熊猫' }, { en: 'cute', cn: '可爱的' }, { en: 'monkey', cn: '猴子' },
  { en: 'tiger', cn: '老虎' }, { en: 'elephant', cn: '大象' }, { en: 'lion', cn: '狮；狮子' },
  { en: 'animal', cn: '动物' }, { en: 'giraffe', cn: '长颈鹿' }, { en: 'tall', cn: '高的' },
  { en: 'fast', cn: '快的' }
];

const PEP_P3_U4 = [
  { en: 'apple', cn: '苹果' }, { en: 'banana', cn: '香蕉' }, { en: 'farm', cn: '农场' },
  { en: 'air', cn: '空气' }, { en: 'orange', cn: '橙子；柑橘' }, { en: 'grape', cn: '葡萄' },
  { en: 'school', cn: '学校' }, { en: 'garden', cn: '花园' }, { en: 'need', cn: '需要' },
  { en: 'water', cn: '给……浇水；水' }, { en: 'flower', cn: '花；花朵' }, { en: 'grass', cn: '草；草地' },
  { en: 'plant', cn: '种植；植物' }, { en: 'new', cn: '新的' }, { en: 'tree', cn: '树' },
  { en: 'sun', cn: '阳光；太阳' }, { en: 'give', cn: '给' }, { en: 'us', cn: '我们' },
  { en: 'them', cn: '它们；他们；她们' }
];

const PEP_P3_U5 = [
  { en: 'colour', cn: '颜色' }, { en: 'orange', cn: '橙红色；橙红色的' }, { en: 'green', cn: '绿色；绿色的' },
  { en: 'red', cn: '红色；红色的' }, { en: 'blue', cn: '蓝色；蓝色的' }, { en: 'make', cn: '使出现；做' },
  { en: 'purple', cn: '紫色；紫色的' }, { en: 'brown', cn: '棕色；棕色的' }, { en: 'bear', cn: '熊' },
  { en: 'yellow', cn: '黄色；黄色的' }, { en: 'duck', cn: '鸭' }, { en: 'sea', cn: '海；海洋' },
  { en: 'pink', cn: '粉色；粉色的' }, { en: 'draw', cn: '画' }, { en: 'white', cn: '白色；白色的' },
  { en: 'black', cn: '黑色；黑色的' }
];

const PEP_P3_U6 = [
  { en: 'old', cn: '(多少)岁；年纪；旧的' }, { en: 'five', cn: '五' }, { en: 'year', cn: '年纪；年' },
  { en: 'one', cn: '一' }, { en: 'two', cn: '二' }, { en: 'three', cn: '三' },
  { en: 'four', cn: '四' }, { en: 'ten', cn: '十' }, { en: 'six', cn: '六' },
  { en: 'seven', cn: '七' }, { en: 'eight', cn: '八' }, { en: 'nine', cn: '九' },
  { en: 'o\'clock', cn: '(表示整点)……点钟' }, { en: 'cut', cn: '切块' }, { en: 'eat', cn: '吃' },
  { en: 'cake', cn: '蛋糕' }
];

BOOKS_PEP.p3 = {
  title: '三年级上册',
  sub: 'PEP · 2024 秋版',
  chapters: [
    { id: 'u1', name: 'Unit 1 · Making friends', en: 'Making friends', words: PEP_P3_U1 },
    { id: 'u2', name: 'Unit 2 · Different families', en: 'Different families', words: PEP_P3_U2 },
    { id: 'u3', name: 'Unit 3 · Amazing animals', en: 'Amazing animals', words: PEP_P3_U3 },
    { id: 'u4', name: 'Unit 4 · Plants around us', en: 'Plants around us', words: PEP_P3_U4 },
    { id: 'u5', name: 'Unit 5 · The colourful world', en: 'The colourful world', words: PEP_P3_U5 },
    { id: 'u6', name: 'Unit 6 · Useful numbers', en: 'Useful numbers', words: PEP_P3_U6 },
  ],
  all: { id: 'all', name: '全部单元', words: [].concat(PEP_P3_U1, PEP_P3_U2, PEP_P3_U3, PEP_P3_U4, PEP_P3_U5, PEP_P3_U6) }
};

const PEP_P3B_U1 = [
  { en: 'where', cn: '在哪里；到哪里' }, { en: 'from', cn: '(表示来源)来自，从……来' },
  { en: 'about', cn: '大约；左右' }, { en: 'today', cn: '今天' }, { en: 'teacher', cn: '教师' },
  { en: 'student', cn: '学生' }, { en: 'after', cn: '在……后面' }, { en: 'who', cn: '谁；什么人' },
  { en: 'girl', cn: '女孩' }, { en: 'neighbour', cn: '邻居' }, { en: 'boy', cn: '男孩' },
  { en: 'woman', cn: '成年女子；妇女' }, { en: 'man', cn: '成年男子；男人' }, { en: 'Mr', cn: '先生' },
  { en: 'classmate', cn: '同班同学' }, { en: 'he', cn: '他' }, { en: 'English', cn: '英语的；英语' },
  { en: 'she', cn: '她' }, { en: 'very', cn: '很；非常；十分' }, { en: 'UK', cn: '英国' },
  { en: 'China', cn: '中国' }, { en: 'Canada', cn: '加拿大' }, { en: 'USA', cn: '美国' }
];

const PEP_P3B_U2 = [
  { en: 'has', cn: '(have的第三人称单数形式)具有（某种外表、特性或特征）' }, { en: 'long', cn: '(长度或距离)长的' },
  { en: 'body', cn: '身体' }, { en: 'short', cn: '短的；个子矮的' }, { en: 'leg', cn: '腿' },
  { en: 'right', cn: '(意见或判断)准确，确切，恰当' }, { en: 'fat', cn: '肥的；肥胖的' }, { en: 'thin', cn: '瘦的' },
  { en: 'slow', cn: '缓慢的；慢的' }, { en: 'love', cn: '喜爱；爱' }, { en: 'tail', cn: '尾；尾巴' },
  { en: 'her', cn: '她；她的' }, { en: 'gift', cn: '礼物' }, { en: 'picture', cn: '图画；绘画' },
  { en: 'card', cn: '贺卡；慰问卡；卡片' }, { en: 'sing', cn: '唱（歌）；演唱' }, { en: 'dance', cn: '跳舞' },
  { en: 'face', cn: '脸；面孔' }, { en: 'all', cn: '所有；全部' }, { en: 'so', cn: '(表示大小或数量)这么，那么' },
  { en: 'talk', cn: '(用某种语言)讲，说；说话' }, { en: 'song', cn: '歌；歌曲' }, { en: 'or', cn: '或；或者；还是' },
  { en: 'much', cn: '许多；大量' }
];

const PEP_P3B_U3 = [
  { en: 'eraser', cn: '橡皮' }, { en: 'find', cn: '找到；找回' }, { en: 'ruler', cn: '直尺' },
  { en: 'pen', cn: '钢笔' }, { en: 'pencil', cn: '铅笔' }, { en: 'book', cn: '书；书籍' },
  { en: 'bag', cn: '包；袋' }, { en: 'paper', cn: '纸' }, { en: 'these', cn: '这些' },
  { en: 'see', cn: '看见' }, { en: 'smell', cn: '闻（气味）' }, { en: 'taste', cn: '尝（味道）' },
  { en: 'hear', cn: '听见；听到' }, { en: 'touch', cn: '触摸；碰' }, { en: 'learn', cn: '学；学习' },
  { en: 'nose', cn: '鼻；鼻子' }, { en: 'tongue', cn: '舌；舌头' }, { en: 'class', cn: '课；班级' },
  { en: 'in class', cn: '在课堂上' }, { en: 'computer', cn: '计算机；电脑' }
];

const PEP_P3B_U4 = [
  { en: 'breakfast', cn: '早餐；早饭' }, { en: 'time', cn: '时间' }, { en: 'bread', cn: '面包' },
  { en: 'egg', cn: '(作食物用的)蛋；鸡蛋' }, { en: 'milk', cn: '(牛或羊等的)奶' },
  { en: 'noodle', cn: '(常用复数)面条' }, { en: 'juice', cn: '果汁' }, { en: 'rice', cn: '大米' },
  { en: 'meat', cn: '肉' }, { en: 'vegetable', cn: '蔬菜' }, { en: 'healthy', cn: '健康的' },
  { en: 'plate', cn: '盘子' }, { en: 'soup', cn: '汤' }, { en: 'fruit', cn: '水果' },
  { en: 'colourful', cn: '五彩缤纷的' }, { en: 'candy', cn: '糖果' }, { en: 'yummy', cn: '很好吃的' }
];

const PEP_P3B_U5 = [
  { en: 'at', cn: '(某处)' }, { en: 'boat', cn: '小船；舟' }, { en: 'cool', cn: '(因时髦、漂亮且与众不同而)酷的，绝妙的' },
  { en: 'keep', cn: '保有；留着' }, { en: 'home', cn: '家；住所' }, { en: 'ball', cn: '球' },
  { en: 'doll', cn: '玩偶；玩具娃娃' }, { en: 'car', cn: '小汽车；轿车' }, { en: 'on', cn: '覆盖、附着在……上' },
  { en: 'shelf', cn: '(复数shelves)架子' }, { en: 'in', cn: '在……内；在……中' }, { en: 'box', cn: '盒子' },
  { en: 'cap', cn: '帽子' }, { en: 'map', cn: '地图' }, { en: 'under', cn: '在（或到、通过）……下面' },
  { en: 'still', cn: '还是；仍然' }, { en: 'put', cn: '放；安置' }
];

const PEP_P3B_U6 = [
  { en: 'fifteen', cn: '十五' }, { en: 'twelve', cn: '十二' }, { en: 'fourteen', cn: '十四' },
  { en: 'thirteen', cn: '十三' }, { en: 'eleven', cn: '十一' }, { en: 'twenty', cn: '二十' },
  { en: 'seventeen', cn: '十七' }, { en: 'sixteen', cn: '十六' }, { en: 'eighteen', cn: '十八' },
  { en: 'nineteen', cn: '十九' }, { en: 'piggy bank', cn: '猪形储钱罐' }, { en: 'pay', cn: '付费' },
  { en: 'back', cn: '回到原处' }
];

BOOKS_PEP.p3b = {
  title: '三年级下册',
  sub: 'PEP · 2025 春版',
  chapters: [
    { id: 'u1', name: 'Unit 1 · Meeting new people', en: 'Meeting new people', words: PEP_P3B_U1 },
    { id: 'u2', name: 'Unit 2 · Expressing yourself', en: 'Expressing yourself', words: PEP_P3B_U2 },
    { id: 'u3', name: 'Unit 3 · Learning better', en: 'Learning better', words: PEP_P3B_U3 },
    { id: 'u4', name: 'Unit 4 · Healthy food', en: 'Healthy food', words: PEP_P3B_U4 },
    { id: 'u5', name: 'Unit 5 · Old toys', en: 'Old toys', words: PEP_P3B_U5 },
    { id: 'u6', name: 'Unit 6 · Numbers in life', en: 'Numbers in life', words: PEP_P3B_U6 },
  ],
  all: { id: 'all', name: '全部单元', words: [].concat(PEP_P3B_U1, PEP_P3B_U2, PEP_P3B_U3, PEP_P3B_U4, PEP_P3B_U5, PEP_P3B_U6) }
};

const PEP_P4_U1 = [
  { en: 'PE', cn: '体育（课）' }, { en: 'job', cn: '工作；职业' }, { en: 'doctor', cn: '医生' },
  { en: 'farmer', cn: '农场主；农民' }, { en: 'nurse', cn: '护士' }, { en: 'office worker', cn: '公司职员' },
  { en: 'factory worker', cn: '工厂工人' }, { en: 'busy', cn: '忙碌的' }, { en: 'tired', cn: '疲倦的' },
  { en: 'chore', cn: '家庭杂务' }, { en: 'cook', cn: '烹饪；煮' }, { en: 'clean', cn: '打扫；干净的' },
  { en: 'room', cn: '房间' }, { en: 'look after', cn: '照顾' }, { en: 'sweep', cn: '扫' },
  { en: 'floor', cn: '地板；地面' }, { en: 'together', cn: '在一起；共同' }, { en: 'people', cn: '人；人们' },
  { en: 'child', cn: '儿童；小孩（复数children）' }
];

const PEP_P4_U2 = [
  { en: 'his', cn: '他的' }, { en: 'strong', cn: '强壮的' }, { en: 'hair', cn: '头发' },
  { en: 'also', cn: '也' }, { en: 'kind', cn: '友好的' }, { en: 'quiet', cn: '文静的' },
  { en: 'best', cn: '最好的' }, { en: 'read', cn: '阅读' }, { en: 'Chinese', cn: '中文；中国人；中国的' },
  { en: 'play', cn: '玩耍' }, { en: 'game', cn: '游戏' }, { en: 'football', cn: '足球运动' },
  { en: 'basketball', cn: '篮球运动' }, { en: 'always', cn: '总是' }
];

const PEP_P4_U3 = [
  { en: 'afternoon', cn: '下午' }, { en: 'there', cn: '(表示存在或发生)；在那里' },
  { en: 'playground', cn: '游乐场；操场' }, { en: 'park', cn: '公园' }, { en: 'over', cn: '在……的远端（或对面）' },
  { en: 'hospital', cn: '医院' }, { en: 'shop', cn: '商店' }, { en: 'toilet', cn: '厕所；卫生间' },
  { en: 'bus stop', cn: '公共汽车站' }, { en: 'library', cn: '图书馆' }, { en: 'sport', cn: '体育运动' },
  { en: 'walk', cn: '散步；行走' }, { en: 'community', cn: '社区' }, { en: 'favourite', cn: '最喜欢的' },
  { en: 'place', cn: '地方；场所' }, { en: 'photo', cn: '照片' }, { en: 'story', cn: '故事' },
  { en: 'buy', cn: '购买' }
];

const PEP_P4_U4 = [
  { en: 'firefighter', cn: '消防队员' }, { en: 'why', cn: '为什么' }, { en: 'driver', cn: '司机' },
  { en: 'cleaner', cn: '清洁工' }, { en: 'cook', cn: '厨师' }, { en: 'delivery worker', cn: '快递员' },
  { en: 'police officer', cn: '警察；警员' }, { en: 'a lot of', cn: '大量；许多' }, { en: 'now', cn: '现在' },
  { en: 'make the bed', cn: '铺床' }, { en: 'old', cn: '过去的；年纪大的；老的' }, { en: 'tell', cn: '讲述；告诉' },
  { en: 'everyone', cn: '每人' }, { en: 'Ms', cn: '(用于女子的姓氏或姓名前，不指明婚否)女士' }
];

const PEP_P4_U5 = [
  { en: 'speak', cn: '说话；发言' }, { en: 'weather', cn: '天气' }, { en: 'sunny', cn: '阳光充足的' },
  { en: 'hot', cn: '热的' }, { en: 'bad', cn: '令人不快的；坏的' }, { en: 'cold', cn: '冷的' },
  { en: 'windy', cn: '多风的' }, { en: 'cloudy', cn: '多云的' }, { en: 'rainy', cn: '阴雨的' },
  { en: 'snowy', cn: '多雪的' }, { en: 'cool', cn: '凉爽的' }, { en: 'warm', cn: '温暖的' },
  { en: 'tomorrow', cn: '在明天' }, { en: 'rain', cn: '下雨；雨' }, { en: 'closed', cn: '关闭的' },
  { en: 'film', cn: '电影' }, { en: 'idea', cn: '想法；主意' }, { en: 'fly', cn: '操纵（飞行器等）；飞' },
  { en: 'kite', cn: '风筝' }, { en: 'snowman', cn: '雪人' }, { en: 'fun', cn: '享乐；乐趣' },
  { en: 'their', cn: '他们的；她们的；它们的' }, { en: 'swim', cn: '游泳' }, { en: 'Sydney', cn: '悉尼' }
];

const PEP_P4_U6 = [
  { en: 'whose', cn: '谁的' }, { en: 'sweater', cn: '毛衣' }, { en: 'sock', cn: '短袜' },
  { en: 'mine', cn: '我的' }, { en: 'wear', cn: '穿；戴' }, { en: 'shirt', cn: '衬衫' },
  { en: 'coat', cn: '大衣；外套' }, { en: 'dress', cn: '连衣裙' }, { en: 'which', cn: '哪一个；哪一些' },
  { en: 'season', cn: '季节' }, { en: 'winter', cn: '冬天' }, { en: 'snow', cn: '下雪；雪' },
  { en: 'get together', cn: '聚会' }, { en: 'spring', cn: '春天' }, { en: 'summer', cn: '夏天' },
  { en: 'autumn', cn: '秋天' }, { en: 'T-shirt', cn: 'T恤衫' }, { en: 'fall', cn: '落下' },
  { en: 'leaf', cn: '叶（复数leaves）' }, { en: 'glove', cn: '手套' }, { en: 'then', cn: '然后；那时' }
];

BOOKS_PEP.p4 = {
  title: '四年级上册',
  sub: 'PEP · 2025 秋版',
  chapters: [
    { id: 'u1', name: 'Unit 1 · Helping at home', en: 'Helping at home', words: PEP_P4_U1 },
    { id: 'u2', name: 'Unit 2 · My friends', en: 'My friends', words: PEP_P4_U2 },
    { id: 'u3', name: 'Unit 3 · Places we live in', en: 'Places we live in', words: PEP_P4_U3 },
    { id: 'u4', name: 'Unit 4 · Helping in the community', en: 'Helping in the community', words: PEP_P4_U4 },
    { id: 'u5', name: 'Unit 5 · The weather and us', en: 'The weather and us', words: PEP_P4_U5 },
    { id: 'u6', name: 'Unit 6 · Changing for the seasons', en: 'Changing for the seasons', words: PEP_P4_U6 },
  ],
  all: { id: 'all', name: '全部单元', words: [].concat(PEP_P4_U1, PEP_P4_U2, PEP_P4_U3, PEP_P4_U4, PEP_P4_U5, PEP_P4_U6) }
};

const PEP_P4B_PRE = [
  { en: 'one', cn: '一' }, { en: 'two', cn: '二' }, { en: 'three', cn: '三' },
  { en: 'four', cn: '四' }, { en: 'five', cn: '五' }, { en: 'six', cn: '六' },
  { en: 'seven', cn: '七' }, { en: 'eight', cn: '八' }, { en: 'nine', cn: '九' },
  { en: 'ten', cn: '十' }, { en: 'eleven', cn: '十一' }, { en: 'twelve', cn: '十二' },
  { en: 'thirteen', cn: '十三' }, { en: 'fourteen', cn: '十四' }, { en: 'fifteen', cn: '十五' },
  { en: 'sixteen', cn: '十六' }, { en: 'seventeen', cn: '十七' }, { en: 'eighteen', cn: '十八' },
  { en: 'nineteen', cn: '十九' }, { en: 'twenty', cn: '二十' }, { en: 'thirty', cn: '三十' },
  { en: 'forty', cn: '四十' }, { en: 'fifty', cn: '五十' }, { en: 'sixty', cn: '六十' },
  { en: 'seventy', cn: '七十' }, { en: 'eighty', cn: '八十' }, { en: 'ninety', cn: '九十' },
  { en: 'hundred', cn: '百' }
];

const PEP_P4B_U1 = [
  { en: 'sorry', cn: '对不起' }, { en: 'late', cn: '迟到；迟发生' }, { en: 'class', cn: '课；课程；班；班级' },
  { en: 'hurry', cn: '快点；赶快' }, { en: 'ready', cn: '准备好' }, { en: 'rule', cn: '规则；规章' },
  { en: 'classroom', cn: '教室' }, { en: 'turn off', cn: '关掉' }, { en: 'light', cn: '灯；光' },
  { en: 'blackboard', cn: '黑板' }, { en: 'desk', cn: '书桌；办公桌' }, { en: 'chair', cn: '椅子' },
  { en: 'tidy', cn: '整洁的；整齐的；使整洁；整理' }, { en: 'music', cn: '音乐' }, { en: 'wall', cn: '墙；壁' },
  { en: 'door', cn: '门' }, { en: 'window', cn: '窗' }, { en: 'fan', cn: '风扇' },
  { en: 'when', cn: '当……时；什么时候' }, { en: 'understand', cn: '懂；理解' }, { en: 'newspaper', cn: '报纸' },
  { en: 'hand out', cn: '分发' }, { en: 'workbook', cn: '练习册；作业本' }
];

const PEP_P4B_U2 = [
  { en: 'watch', cn: '看' }, { en: 'TV', cn: '电视' }, { en: 'homework', cn: '家庭作业' },
  { en: 'first', cn: '首先；首次；第一' }, { en: 'wet', cn: '湿的；未干的' }, { en: 'run', cn: '跑；奔跑' },
  { en: 'house', cn: '房子' }, { en: 'safe', cn: '安全的' }, { en: 'word', cn: '言语；单词；字' },
  { en: 'wash', cn: '洗' }, { en: 'loud', cn: '说话太大声的；吵闹的' }, { en: 'sleep', cn: '睡觉' },
  { en: 'bedroom', cn: '卧室' }, { en: 'kitchen', cn: '厨房' }, { en: 'living room', cn: '客厅；起居室' },
  { en: 'study', cn: '书房' }, { en: 'bathroom', cn: '浴室；洗手间' },
  { en: 'work', cn: '(花费时间和精力)做（某事）；工作' }, { en: 'think', cn: '想；思考' },
  { en: 'hard', cn: '努力地；费力地' }, { en: 'follow', cn: '遵循，听从（忠告、指示等）' },
  { en: 'feel', cn: '觉得；感到' }
];

const PEP_P4B_U3 = [
  { en: 'over', cn: '结束（的）' }, { en: 'kid', cn: '小孩' }, { en: 'dinner', cn: '(中午或晚上吃的)正餐' },
  { en: 'art', cn: '美术；艺术' }, { en: 'lunch', cn: '午餐' }, { en: 'maths', cn: '数学' },
  { en: 'get up', cn: '起床' }, { en: 'go to school', cn: '上学' }, { en: 'go home', cn: '回家' },
  { en: 'go to bed', cn: '上床睡觉' }, { en: 'want', cn: '想要' }, { en: 'clock', cn: '时钟' },
  { en: 'just', cn: '只是；仅仅；正要' }, { en: 'minute', cn: '分钟' }
];

const PEP_P4B_U4 = [
  { en: 'trousers', cn: '裤子' }, { en: 'pair', cn: '(由连在一起的相似两部分构成的)一条，一副' },
  { en: 'clothes', cn: '衣服；服装' }, { en: 'shorts', cn: '短裤' }, { en: 'jacket', cn: '夹克衫' },
  { en: 'skirt', cn: '裙子' }, { en: 'dear', cn: '天哪' }, { en: 'expensive', cn: '昂贵的；价格高的' },
  { en: 'take', cn: '买下' }, { en: 'cheap', cn: '便宜的' }, { en: 'shoe', cn: '鞋' },
  { en: 'beautiful', cn: '美丽的' }, { en: 'hat', cn: '帽子' }, { en: 'sunglasses', cn: '太阳镜；墨镜' },
  { en: 'free', cn: '免费的' }, { en: 'large', cn: '(服装、食物、日用品等)大型号的' }, { en: 'size', cn: '尺码；号' },
  { en: 'list', cn: '清单；目录' }, { en: 'try', cn: '试穿' }, { en: 'any', cn: '任何的；任一的' }
];

const PEP_P4B_U5 = [
  { en: 'cow', cn: '奶牛' }, { en: 'horse', cn: '马' }, { en: 'sheep', cn: '绵羊' },
  { en: 'pig', cn: '猪' }, { en: 'chicken', cn: '鸡；鸡肉' }, { en: 'tomato', cn: '西红柿' },
  { en: 'bee', cn: '蜜蜂' }, { en: 'mouse', cn: '(复数mice)老鼠' }, { en: 'carrot', cn: '胡萝卜' },
  { en: 'potato', cn: '土豆' }, { en: 'green bean', cn: '四季豆' }, { en: 'can', cn: '(盛食品或饮料的)金属罐' },
  { en: 'a box of', cn: '一盒，一箱（东西）' }
];

const PEP_P4B_U6 = [
  { en: 'feed', cn: '给（人或动物）食物；饲养' }, { en: 'pass', cn: '给；递' }, { en: 'pick', cn: '采；摘' },
  { en: 'milk', cn: '挤奶' }, { en: 'knife', cn: '刀' }, { en: 'fork', cn: '餐叉' },
  { en: 'chopstick', cn: '（常用复数）筷子' }, { en: 'waste', cn: '浪费；废品' }, { en: 'food', cn: '菜肴；食物' },
  { en: 'delicious', cn: '美味的；可口的' }, { en: 'clear the table', cn: '收拾餐桌' },
  { en: 'bowl', cn: '碗' }, { en: 'spoon', cn: '勺；匙；调羹' }, { en: 'set', cn: '摆放餐具' },
  { en: 'supermarket', cn: '超市' }, { en: 'by oneself', cn: '（某人）独立地；单独' },
  { en: 'week', cn: '周；星期' }, { en: 'salad', cn: '蔬菜沙拉' }, { en: 'ad', cn: '广告' }
];

BOOKS_PEP.p4b = {
  title: '四年级下册',
  sub: 'PEP · 2026 春版',
  chapters: [
    { id: 'pre', name: 'Numbers（数字复习）', en: 'Numbers', words: PEP_P4B_PRE },
    { id: 'u1', name: 'Unit 1 · Class rules', en: 'Class rules', words: PEP_P4B_U1 },
    { id: 'u2', name: 'Unit 2 · Family rules', en: 'Family rules', words: PEP_P4B_U2 },
    { id: 'u3', name: 'Unit 3 · Time for school', en: 'Time for school', words: PEP_P4B_U3 },
    { id: 'u4', name: 'Unit 4 · Going shopping', en: 'Going shopping', words: PEP_P4B_U4 },
    { id: 'u5', name: 'Unit 5 · Farms and us', en: 'Farms and us', words: PEP_P4B_U5 },
    { id: 'u6', name: 'Unit 6 · From farm to table', en: 'From farm to table', words: PEP_P4B_U6 },
  ],
  all: { id: 'all', name: '全部单元', words: [].concat(PEP_P4B_PRE, PEP_P4B_U1, PEP_P4B_U2, PEP_P4B_U3, PEP_P4B_U4, PEP_P4B_U5, PEP_P4B_U6) }
};

const PEP_P5_U1 = [
  { en: 'team', cn: '(游戏或运动的)队；(一起工作的)组，班' }, { en: 'player', cn: '运动员；参赛选手' },
  { en: 'him', cn: '他' }, { en: 'lovely', cn: '美丽的；优美的' }, { en: 'clever', cn: '聪明的；聪颖的' },
  { en: 'young', cn: '幼小的；年轻的' }, { en: 'hard-working', cn: '工作努力的；辛勤的' },
  { en: 'science', cn: '科学；自然科学' }, { en: 'robot', cn: '机器人' }, { en: 'jump', cn: '跳；跃' },
  { en: 'rope', cn: '绳；粗绳' }, { en: 'piano', cn: '钢琴' }, { en: 'chess', cn: '国际象棋' },
  { en: 'front', cn: '前部' }, { en: 'easy', cn: '容易的；轻易的' }, { en: 'star', cn: '歌唱（或表演）明星' },
  { en: 'wonderful', cn: '精彩的；绝妙的' }, { en: 'Australia', cn: '澳大利亚' }
];

const PEP_P5_U2 = [
  { en: 'sad', cn: '悲哀的；难过的' }, { en: 'matter', cn: '事情；问题' }, { en: 'project', cn: '项目；方案' },
  { en: 'centre', cn: '中心' }, { en: 'agree', cn: '同意；赞成' }, { en: 'finish', cn: '完成；做好' },
  { en: 'Monday', cn: '星期一' }, { en: 'worried', cn: '担心的；担忧的' }, { en: 'both', cn: '两者' },
  { en: 'excited', cn: '激动的；兴奋的' }, { en: 'wrong', cn: '错误的' }, { en: 'angry', cn: '愤怒的；生气的' },
  { en: 'afraid', cn: '担心；害怕' }, { en: 'parent', cn: '父亲；母亲' }, { en: 'ask', cn: '问；询问' },
  { en: 'move', cn: '搬家；移动' }, { en: 'yours', cn: '您的（用于书信结尾的签名前）' }
];

const PEP_P5_U3 = [
  { en: 'Wednesday', cn: '星期三' }, { en: 'subject', cn: '科目；学科' }, { en: 'Monday', cn: '星期一' },
  { en: 'Tuesday', cn: '星期二' }, { en: 'Friday', cn: '星期五' }, { en: 'because', cn: '因为' },
  { en: 'Thursday', cn: '星期四' }, { en: 'start', cn: '开始' }, { en: 'usually', cn: '通常地；经常地' },
  { en: 'weekend', cn: '周末' }, { en: 'sometimes', cn: '有时；间或' }, { en: 'Saturday', cn: '星期六' },
  { en: 'Sunday', cn: '星期日' }, { en: 'lesson', cn: '课；一节课' }, { en: 'evening', cn: '晚上；傍晚' },
  { en: 'answer', cn: '答复；回答' }, { en: 'ping-pong', cn: '乒乓球' }, { en: 'night', cn: '夜；夜晚' },
  { en: 'visit', cn: '看望；拜访；参观' }, { en: 'grandparent', cn: '祖父；祖母；外祖父；外祖母' }
];

const PEP_P5_U4 = [
  { en: 'stay', cn: '待；保持；继续是' }, { en: 'should', cn: '(提出或征询建议)该，可以' },
  { en: 'flu', cn: '流行性感冒；流感' }, { en: 'else', cn: '其他的；别的' }, { en: 'exercise', cn: '锻炼；训练；操练' },
  { en: 'enough', cn: '足够的；充足的；充分的' }, { en: 'if', cn: '如果；假若；倘若' }, { en: 'habit', cn: '习惯' },
  { en: 'show', cn: '(电视或广播)节' }, { en: 'phone', cn: '电话；电话机' }, { en: 'then', cn: '那么；因此；既然如此' },
  { en: 'rest', cn: '休息；放松' }, { en: 'take care of', cn: '爱护；照顾' }, { en: 'check', cn: '查看；查明' },
  { en: 'less', cn: '(与不可数名词连用)较少的，更少的' }, { en: 'brush', cn: '(用刷子)刷净，刷亮，刷平顺' },
  { en: 'tooth', cn: '(复数teeth /tiːθ/)牙；齿' }, { en: 'twice', cn: '两次；两遍' },
  { en: 'hour', cn: '小时' }, { en: 'free', cn: '没有安排活动的；空闲的' }
];

const PEP_P5_U5 = [
  { en: 'hungry', cn: '感到饿的' }, { en: 'beef', cn: '牛肉' }, { en: 'ice cream', cn: '(一份)冰激凌' },
  { en: 'little', cn: '少许；一点' }, { en: 'dumpling', cn: '饺子；汤圆' }, { en: 'tea', cn: '茶叶；茶；茶水' },
  { en: 'hamburger', cn: '汉堡包；汉堡牛肉饼' }, { en: 'Mrs', cn: '(用于女子的姓氏或姓名前)太太，夫人' },
  { en: 'coconut', cn: '椰子' }, { en: 'interesting', cn: '有趣的；有吸引力的' }, { en: 'seed', cn: '种子；籽' },
  { en: 'pull', cn: '拔出；抽出' }, { en: 'pull up', cn: '拔出' }, { en: 'stem', cn: '(花草的)茎；(花或叶的)梗，柄' },
  { en: 'root', cn: '根；根茎' }, { en: 'lotus', cn: '莲属植物' }, { en: 'lake', cn: '湖；湖泊' },
  { en: 'world', cn: '世界；地球；天下' }, { en: 'round', cn: '圆形的；环形的；球形的' },
  { en: 'different', cn: '不同的；有区别的；有差异的' }, { en: 'way', cn: '方法；手段；途径；方式' }
];

const PEP_P5_U6 = [
  { en: 'river', cn: '河；江' }, { en: 'nature', cn: '自然界；大自然' }, { en: 'waterfall', cn: '瀑布' },
  { en: 'forest', cn: '森林；林区' }, { en: 'famous', cn: '著名的；出名的' }, { en: 'mountain', cn: '高山；山岳' },
  { en: 'wind', cn: '风；气流' }, { en: 'trip', cn: '(尤指短程往返的)旅行，旅游，出行' },
  { en: 'dangerous', cn: '有危险的；不安全的' }, { en: 'heavy', cn: '程度大的；严重的' },
  { en: 'hotel', cn: '旅馆；旅社' }, { en: 'close', cn: '关；关闭；闭上' }, { en: 'umbrella', cn: '伞；雨伞' },
  { en: 'raincoat', cn: '雨衣' }, { en: 'worry', cn: '担心；担忧；发愁' }, { en: 'fine', cn: '晴朗的' },
  { en: 'fog', cn: '雾' }, { en: 'flood', cn: '洪水；水灾' }, { en: 'fire', cn: '火；火灾' },
  { en: 'know', cn: '知道；了解' }, { en: 'before', cn: '在……之前' }, { en: 'go hiking', cn: '徒步旅行' },
  { en: 'bring', cn: '带……到某处；带来；取来' }
];

BOOKS_PEP.p5 = {
  title: '五年级上册',
  sub: 'PEP · 2026 秋版',
  chapters: [
    { id: 'u1', name: 'Unit 1 · Different friends', en: 'Different friends', words: PEP_P5_U1 },
    { id: 'u2', name: 'Unit 2 · My feelings', en: 'My feelings', words: PEP_P5_U2 },
    { id: 'u3', name: 'Unit 3 · Work and play', en: 'Work and play', words: PEP_P5_U3 },
    { id: 'u4', name: 'Unit 4 · Healthy habits', en: 'Healthy habits', words: PEP_P5_U4 },
    { id: 'u5', name: 'Unit 5 · Food we eat', en: 'Food we eat', words: PEP_P5_U5 },
    { id: 'u6', name: 'Unit 6 · Nature and us', en: 'Nature and us', words: PEP_P5_U6 },
  ],
  all: { id: 'all', name: '全部单元', words: [].concat(PEP_P5_U1, PEP_P5_U2, PEP_P5_U3, PEP_P5_U4, PEP_P5_U5, PEP_P5_U6) }
};

const PEP_P6_U1 = [
  { en: 'was', cn: '（be的第一和第三人称单数过去式）' }, { en: 'climb', cn: '攀登；爬' },
  { en: 'kilometre', cn: '千米；公里' }, { en: 'gingerbread house', cn: '姜饼屋' },
  { en: 'send', cn: '邮寄；发送' }, { en: 'go', cn: '（过去式went）去；走' }, { en: 'thousand', cn: '一千' },
  { en: 'clay', cn: '黏土；陶土' }, { en: 'see', cn: '（过去式saw）看见' }, { en: 'village', cn: '村庄；村镇' },
  { en: 'eat', cn: '（过去式ate）吃' }, { en: 'dry', cn: '干的' },
  { en: 'take', cn: '（过去式took）做（某个动作；和名词连用代替某个动词）' }, { en: 'view', cn: '景色' },
  { en: 'inspiring', cn: '鼓舞人心的' }, { en: 'bamboo', cn: '竹；竹子' }, { en: 'pumpkin', cn: '南瓜' },
  { en: 'restaurant', cn: '餐馆；餐厅' }, { en: 'airport', cn: '机场' }, { en: 'New Zealand', cn: '新西兰' },
  { en: 'Hong Kong-Zhuhai-Macao Bridge', cn: '港珠澳大桥' }, { en: 'Paris', cn: '巴黎' },
  { en: 'Eiffel Tower', cn: '埃菲尔铁塔' }, { en: 'Terracotta Warriors', cn: '兵马俑' },
  { en: 'Jinggangshan Revolution Museum', cn: '井冈山革命博物馆' }, { en: 'the Red Army', cn: '红军' }
];

const PEP_P6_U2 = [
  { en: 'paste', cn: '粘贴' }, { en: 'dress', cn: '穿衣服' }, { en: 'gala', cn: '演出；庆典' },
  { en: 'count down', cn: '倒计时' }, { en: 'marathon', cn: '马拉松赛跑' }, { en: 'as', cn: '作为' },
  { en: 'race', cn: '赛跑；速度竞赛' }, { en: 'run', cn: '（过去式ran）跑；奔跑' }, { en: 'cheer', cn: '欢呼；加油' },
  { en: 'book fair', cn: '书市' }, { en: 'writer', cn: '作家；作者' }, { en: 'read', cn: '（过去式read）阅读' },
  { en: 'make', cn: '（过去式made）做；使出现' }, { en: 'sing', cn: '（过去式sang）唱（歌）；演唱' },
  { en: 'wear', cn: '（过去式wore）穿；戴' }, { en: 'yesterday', cn: '昨天' }, { en: 'notice', cn: '通知' },
  { en: 'wake', cn: '（过去式woke）醒；醒来' }, { en: 'later', cn: '随后；后来' }, { en: 'judge', cn: '裁判' },
  { en: 'begin', cn: '（过去式began）开始' }, { en: 'win', cn: '（过去式won）获胜' },
  { en: 'winner', cn: '获胜的人（或队）；成功者' }, { en: 'ever', cn: '（进行比较时用于加强语气）以往任何时候' },
  { en: 'exciting', cn: '令人激动的' }
];

const PEP_P6_U3 = [
  { en: 'cold', cn: '感冒' }, { en: 'ill', cn: '不舒服；生病的' }, { en: 'head', cn: '头；头部' },
  { en: 'runny nose', cn: '流鼻涕' }, { en: 'soon', cn: '很快；马上' }, { en: 'fever', cn: '发烧；发热' },
  { en: 'cough', cn: '咳嗽' }, { en: 'discuss', cn: '讨论；商量' }, { en: 'diet', cn: '日常饮食' },
  { en: 'stay up', cn: '熬夜' }, { en: 'cry', cn: '哭；哭泣' }, { en: 'another', cn: '另一；不同的（人或事物）' },
  { en: 'call', cn: '（给……）打电话' }, { en: 'email', cn: '电子邮件' }, { en: 'unhappy', cn: '不快乐的；难过的' },
  { en: 'glass', cn: '一杯（的量）；玻璃' }, { en: 'may', cn: '也许；可能' }, { en: 'add', cn: '补充说；增加' },
  { en: 'video', cn: '视频；录像' }, { en: 'better', cn: '舒畅些的；（病势）好转的' }
];

const PEP_P6_U4 = [
  { en: 'money', cn: '钱' }, { en: 'pocket money', cn: '零花钱' }, { en: 'schoolbag', cn: '书包' },
  { en: 'goods', cn: '商品' }, { en: 'drink', cn: '饮料' }, { en: 'service', cn: '服务' },
  { en: 'haircut', cn: '理发；发型' }, { en: 'microscope', cn: '显微镜' }, { en: 'lucky', cn: '幸运的' },
  { en: 'half', cn: '一半' }, { en: 'save up', cn: '攒钱' }, { en: 'sale', cn: '特价销售；出售' },
  { en: 'ticket', cn: '票' }, { en: 'manage', cn: '管理' }, { en: 'sell', cn: '出售；售卖' },
  { en: 'jar', cn: '罐子' }, { en: 'for example', cn: '例如' }
];

const PEP_P6_U5 = [
  { en: 'planet', cn: '行星' }, { en: 'earth', cn: '地球' }, { en: 'sky', cn: '天；天空' },
  { en: 'daytime', cn: '白天' }, { en: 'cloud', cn: '云' }, { en: 'moon', cn: '月球；月亮；卫星' },
  { en: 'star', cn: '恒星；星' }, { en: 'space', cn: '太空；空间' }, { en: 'outer space', cn: '外太空' },
  { en: 'space station', cn: '空间站' }, { en: 'ocean', cn: '大海；海洋' }, { en: 'marble', cn: '（玻璃）弹子' },
  { en: 'satellite', cn: '人造卫星' }, { en: 'soil', cn: '土壤' }, { en: 'alien', cn: '外星生物' },
  { en: 'sunrise', cn: '日出' }, { en: 'rover', cn: '探测器' }, { en: 'into', cn: '朝；进入' },
  { en: 'telescope', cn: '望远镜' }, { en: 'astronaut', cn: '航天员；宇航员' },
  { en: 'spaceship', cn: '宇宙飞船' }, { en: 'month', cn: '月；月份' }, { en: 'taikonaut', cn: '中国航天员' },
  { en: 'cloth', cn: '（一块）布；织物' }, { en: 'toothpaste', cn: '牙膏' }, { en: 'question', cn: '问题' },
  { en: 'sunset', cn: '日落' }, { en: 'time', cn: '次；回' }, { en: 'Mars', cn: '火星' }
];

const PEP_P6_U6 = [
  { en: 'power', cn: '能；能量' }, { en: 'electricity', cn: '电' }, { en: 'solar', cn: '太阳的' },
  { en: 'type', cn: '类型；种类' }, { en: 'energy', cn: '能源' }, { en: 'light', cn: '照亮' },
  { en: 'heat', cn: '加热；（使）变暖；热量' }, { en: 'cool', cn: '（使）变凉；冷却' }, { en: 'run', cn: '（使）运转' },
  { en: 'resource', cn: '资源' }, { en: 'run out', cn: '用完' }, { en: 'change', cn: '（使）不同；改变' },
  { en: 'quick', cn: '迅速的；快的' }, { en: 'shower', cn: '淋浴' }, { en: 'unplug', cn: '拔掉……的电源插头' },
  { en: 'difference', cn: '差别；不同（之处）' }, { en: 'reduce', cn: '减少' },
  { en: 'air conditioner', cn: '空调机' }, { en: 'drive', cn: '驾驶；开车' },
  { en: 'reuse', cn: '再次使用；重复使用' }, { en: 'own', cn: '自己的' }, { en: 'market', cn: '集市；市场' },
  { en: 'bottle', cn: '瓶子' }, { en: 'top', cn: '（位置、级别或程度）最高的' }, { en: 'useful', cn: '有用的；有益的' },
  { en: 'dirty', cn: '脏的' }, { en: 'side', cn: '一面；一边' }
];

BOOKS_PEP.p6 = {
  title: '六年级上册',
  sub: 'PEP · 2027 秋版',
  chapters: [
    { id: 'u1', name: 'Unit 1 · Amazing places', en: 'Amazing places', words: PEP_P6_U1 },
    { id: 'u2', name: 'Unit 2 · Getting together', en: 'Getting together', words: PEP_P6_U2 },
    { id: 'u3', name: 'Unit 3 · Healthy life', en: 'Healthy life', words: PEP_P6_U3 },
    { id: 'u4', name: 'Unit 4 · Managing money well', en: 'Managing money well', words: PEP_P6_U4 },
    { id: 'u5', name: 'Unit 5 · Exploring space', en: 'Exploring space', words: PEP_P6_U5 },
    { id: 'u6', name: 'Unit 6 · Energy, nature and us', en: 'Energy, nature and us', words: PEP_P6_U6 },
  ],
  all: { id: 'all', name: '全部单元', words: [].concat(PEP_P6_U1, PEP_P6_U2, PEP_P6_U3, PEP_P6_U4, PEP_P6_U5, PEP_P6_U6) }
};

module.exports = { BOOKS_PEP };
