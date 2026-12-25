import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  baseScores,
  calculateBonus,
  compactWordText,
  competitionScores,
  emptyBase,
  findCompetitionMatches,
  fitImageDimensions,
  highestOnly,
  isTranslationCompetition,
  normalizeCompetitionCategory,
  normalizedName,
  rawPageScore,
  recognizeCompetition,
  scorePages,
  supplementalCompetitionCategory,
  type BaseState,
  type Entry,
  type PageId,
} from "../app/page";

const entry = (overrides: Partial<Entry> = {}): Entry => ({
  id: crypto.randomUUID(),
  page: "competition",
  name: "测试项目",
  date: "2026-05",
  level: "国家级",
  award: "一等奖",
  score: 1,
  basis: "测试依据",
  remark: "",
  proofs: [],
  ...overrides,
});

describe("学科竞赛分值表", () => {
  const expected: Record<string, number[]> = {
    "A类1级": [20, 18, 15, 12, 8],
    "A类2级": [15, 12, 10, 8, 6],
    "A类3级": [13.5, 11, 9, 6.5, 4.5],
    "B类1级": [12, 10, 8, 5, 3],
    "B类2级": [10, 8, 5, 3, 2],
    "C类": [6, 4, 3, 2, 1],
    "D类": [4, 3, 2, 1, 0.5],
  };
  const awards = ["特等奖", "一等奖", "二等奖", "三等奖", "优秀奖"];

  it.each(Object.entries(expected).flatMap(([category, scores]) =>
    awards.map((award, index) => [category, award, scores[index]] as const),
  ))("%s %s 应为 %s 分", (category, award, score) => {
    expect(competitionScores[category][award]).toBe(score);
  });

  it.each([
    ["A1", "A类1级"], ["A类1级", "A类1级"], ["a2级", "A类2级"],
    ["A 3", "A类3级"], ["B1", "B类1级"], ["b2类", "B类2级"],
    ["C", "C类"], ["D级", "D类"],
  ])("目录类别 %s 可规范为 %s", (input, expectedCategory) => {
    expect(normalizeCompetitionCategory(input)).toBe(expectedCategory);
  });
});

describe("竞赛层级认定", () => {
  it.each([
    ["A1", "国家级", "A类1级"],
    ["A1", "省级", "B类1级"],
    ["A2", "省级", "B类1级"],
    ["A3", "省级", "B类2级"],
    ["A1", "校级", "C类"],
    ["A2", "校级", "D类"],
    ["A3", "校级", "文体活动"],
    ["A1", "院级", "D类"],
    ["B1", "市级", ""],
    ["B2", "校级", ""],
  ])("%s 的%s认定为 %s", (category, level, expectedCategory) => {
    expect(recognizeCompetition(category, level).category).toBe(expectedCategory);
  });

  it("市级项目必须提示学院审核", () => {
    expect(recognizeCompetition("A1", "市级").basis).toContain("学院审核");
  });
});

describe("补充D类与板块边界", () => {
  it.each([
    "大学生“互联网+教育”创意设计大赛",
    "江南大学未来教师技能大赛",
    "教师技能大赛",
    "江苏省师范生教学基本功大赛校赛",
    "江南大学人文学院“柏斯杯”音乐舞蹈大赛",
    "“文启杯”长三角高校文学大赛",
    "中华经典诵写讲大赛校赛",
  ])("%s 自动识别为D类", (name) => {
    expect(supplementalCompetitionCategory(name)).toBe("D类");
  });

  it.each(["江苏省翻译大赛", "江苏省笔译大赛", " 江苏省 笔译大赛 "])(
    "%s 应转入文体活动",
    (name) => expect(isTranslationCompetition(name)).toBe(true),
  );

  it("竞赛搜索忽略常见标点并去重", () => {
    const catalog = [
      { 竞赛名称: "大学生互联网＋教育创意设计大赛", 竞赛类别: "A1" },
      { 竞赛名称: "大学生互联网＋教育创意设计大赛", 竞赛类别: "A1" },
    ];
    const matches = findCompetitionMatches(catalog, "互联网+教育", 12);
    expect(matches.length).toBeGreaterThan(0);
    expect(new Set(matches.map(item => normalizedName(item.竞赛名称))).size).toBe(matches.length);
  });
});

describe("基础分边界", () => {
  const score = (changes: Partial<BaseState>) => baseScores({ ...emptyBase, ...changes,
    activityFilled:"activities" in changes, laborFilled:"volunteer" in changes,
    dormFilled:["dorm1","dorm2","appliance","criticism"].some(key=>key in changes),
    secondFilled:["secondHours","grade","winter","summer","practiceCount","total200"].some(key=>key in changes),
  });

  it.each([
    [0, 4], [1, 6], [2, 8], [3, 10], [8, 10],
  ])("学风活动 %s 次计 %s 分", (activities, expectedScore) => {
    expect(score({ activities }).activity).toBe(expectedScore);
  });

  it.each([
    [0, 0], [1, 2], [2.5, 5], [4, 8], [5, 10], [10, 10],
  ])("公益劳动 %s 工时计 %s 分", (volunteer, expectedScore) => {
    expect(score({ volunteer }).labor).toBe(expectedScore);
  });

  it("宿舍分取两个学期平均并扣除违规", () => {
    expect(score({ dorm1: 90, dorm2: 80 }).average).toBe(85);
    expect(score({ dorm1: 90, dorm2: 80 }).dorm).toBe(9);
    expect(score({ dorm1: 90, dorm2: 80, appliance: 1 }).dorm).toBe(7);
  });

  it("两个宿舍平均分均为0时不产生默认分", () => {
    expect(score({ dorm1: 0, dorm2: 0 }).dorm).toBe(0);
  });

  it("尚未填写时四项保持0分", () => {
    expect(baseScores(emptyBase).total).toBe(0);
  });

  it("明确填写大四0学时时按每少2学时扣1分", () => {
    expect(score({ secondHours: 0, grade: "大四及其他" }).second).toBe(20);
  });

  it("第二课堂满40学时且大二寒暑假实践均完成时为40分", () => {
    expect(score({ secondHours: 40, grade: "大二", winter: true, summer: true }).second).toBe(40);
  });

  it("大二每缺一次寒暑假实践扣10分", () => {
    expect(score({ secondHours: 40, grade: "大二", winter: true, summer: false }).second).toBe(30);
    expect(score({ secondHours: 40, grade: "大二", winter: false, summer: false }).second).toBe(20);
  });

  it("所有基础分组合始终位于0到70", () => {
    fc.assert(fc.property(
      fc.record({
        activities: fc.integer({ min: 0, max: 100 }),
        volunteer: fc.integer({ min: 0, max: 100 }),
        dorm1: fc.integer({ min: 0, max: 100 }),
        dorm2: fc.integer({ min: 0, max: 100 }),
        appliance: fc.integer({ min: 0, max: 20 }),
        criticism: fc.integer({ min: 0, max: 20 }),
        secondHours: fc.integer({ min: 0, max: 500 }),
        grade: fc.constantFrom("大一", "大二", "大三", "大四及其他"),
        winter: fc.boolean(), summer: fc.boolean(),
        practiceCount: fc.integer({ min: 0, max: 10 }), total200: fc.boolean(),
      }),
      input => {
        const result = baseScores(input);
        return result.total >= 0 && result.total <= 70;
      },
    ), { numRuns: 500 });
  });
});

describe("累计、封顶与重复项目", () => {
  it.each([
    [1600, 400, 430, 108],
    [400, 1600, 75, 300],
    [800, 800, 300, 300],
  ])("图片 %sx%s 等比例缩放为 %sx%s", (width, height, expectedWidth, expectedHeight) => {
    expect(fitImageDimensions(width, height)).toEqual({ width: expectedWidth, height: expectedHeight });
  });

  it("Word汇总表中的过长文字会压缩并提示查看前文", () => {
    expect(compactWordText("12345 67890", 8)).toBe("12……详见前文");
    expect(compactWordText("短备注", 10)).toBe("短备注");
  });

  it("同名项目忽略空格和标点并只取最高分", () => {
    const entries = [
      entry({ id: "low", name: "挑战杯（校赛）", score: 2 }),
      entry({ id: "high", name: "挑战杯校赛", score: 5 }),
    ];
    expect(highestOnly(entries).map(item => item.id)).toEqual(["high"]);
  });

  it("待认定项目即使同名也分别保留", () => {
    const entries = [entry({ id: "a", page: "custom" }), entry({ id: "b", page: "custom" })];
    expect(highestOnly(entries)).toHaveLength(2);
  });

  it("学生干部同一组织只计最高一项且最多计两个不同组织", () => {
    const entries = [
      entry({ id:"class-low", page:"cadre", name:"2024级某班 · 宣传委员", level:"2024级某班", score:1 }),
      entry({ id:"class-high", page:"cadre", name:"2024级某班 · 班长", level:"2024级某班", score:4 }),
      entry({ id:"union", page:"cadre", name:"院学生会部长", level:"院学生会", score:3 }),
      entry({ id:"party", page:"cadre", name:"党支部委员", level:"党支部", score:2 }),
    ];
    expect(highestOnly(entries).filter(item=>item.page==="cadre").map(item=>item.id)).toEqual(["class-high","union"]);
    expect(scorePages(entries,["cadre"],5)).toBe(5);
  });

  it("同属校级类型但组织名称不同的任职不会被错误合并", () => {
    const entries = [
      entry({ id:"union", page:"cadre", name:"校学生会 · 部长", level:"校学生会", score:2 }),
      entry({ id:"youth", page:"cadre", name:"校青年志愿者协会 · 部长", level:"校青年志愿者协会", score:2 }),
    ];
    expect(highestOnly(entries).filter(item=>item.page==="cadre")).toHaveLength(2);
  });

  it("非校院组织文体项目累计不超过1分", () => {
    const entries = Array.from({ length: 5 }, (_, index) => entry({
      id: `external-${index}`, page: "culture", name: `校外活动${index}`,
      level: "非学校、学院组织", score: 0.5,
    }));
    expect(rawPageScore(entries, "culture")).toBe(1);
  });

  it("专业证书、宿舍、海外和其他均执行栏目上限", () => {
    expect(scorePages([entry({ page: "certificate", score: 8 })], ["certificate"], 5)).toBe(5);
    expect(scorePages([entry({ page: "dorm", score: 8 })], ["dorm"], 3)).toBe(3);
    expect(scorePages([entry({ page: "overseas", score: 8 })], ["overseas"], 2)).toBe(2);
    expect(scorePages([entry({ page: "other", score: 8 })], ["other"], 2)).toBe(2);
  });

  it("科研与学科竞赛合计不超过20分", () => {
    const entries = [entry({ page: "research", name: "论文", score: 15 }), entry({ name: "竞赛", score: 12 })];
    expect(scorePages(entries, ["competition", "research"], 20)).toBe(20);
  });

  it("职务范围内发表累计不超过5分", () => {
    const entries = [1, 2, 3].map(index => entry({ page: "research", name: `作品${index}`, score: 4, basis: "实习或职务范围内发表" }));
    expect(rawPageScore(entries, "research")).toBe(5);
  });

  it("校院级艺术专业实践累计不超过10分", () => {
    const entries = [1, 2, 3].map(index => entry({ page: "research", name: `演出${index}`, score: 6, basis: "艺术专业实践，校级表演项目" }));
    expect(rawPageScore(entries, "research")).toBe(10);
  });

  it("任意非负项目在封顶后不会超过栏目上限", () => {
    fc.assert(fc.property(
      fc.array(fc.float({ min: 0, max: 100, noNaN: true }), { maxLength: 30 }),
      fc.float({ min: 0, max: 30, noNaN: true }),
      (scores, cap) => {
        const entries = scores.map((value, index) => entry({ id: String(index), name: `项目${index}`, page: "other", score: value }));
        const total = scorePages(entries, ["other"], cap);
        return total >= 0 && total <= cap + Number.EPSILON;
      },
    ), { numRuns: 300 });
  });
});

describe("常见加分项目自动计算", () => {
  it.each([
    ["英语四级425", "certificate" as PageId, { mode: "英语四级", result: 425 }, 1],
    ["英语四级580", "certificate" as PageId, { mode: "英语四级", result: 580 }, 3],
    ["英语六级425", "certificate" as PageId, { mode: "英语六级", result: 425 }, 2],
    ["计算机二级", "certificate" as PageId, { mode: "计算机等级考试", level: "二级" }, 3],
    ["普通话二甲", "certificate" as PageId, { mode: "普通话等级考试", level: "二级甲等" }, 3],
    ["雅思达标", "certificate" as PageId, { mode: "雅思／托福／GRE", result: "雅思6.5分及以上" }, 4],
    ["省级实践先进个人", "practice" as PageId, { mode: "社会实践先进个人／先进工作者", level: "省（市）级", name: "实践表彰" }, 3],
    ["省级志愿表彰", "culture" as PageId, { mode: "志愿服务竞争性表彰", level: "省级", name: "志愿表彰" }, 4],
    ["社区志愿表彰", "culture" as PageId, { mode: "志愿服务竞争性表彰", level: "地方街道／社区", name: "志愿表彰" }, 1],
    ["院级运动队封顶", "culture" as PageId, { mode: "院级体育运动队", training: 0.8, count: 5, name: "院队" }, 1],
    ["国家级大创负责人结题", "research" as PageId, { mode: "大学生创新创业项目", kind: "国家级创业项目", identity: "负责人", completed: true, name: "大创" }, 6],
    ["国家级大创成员结题", "research" as PageId, { mode: "大学生创新创业项目", kind: "国家级创业项目", identity: "其他成员", completed: true, name: "大创" }, 4.8],
    ["未结题大创", "research" as PageId, { mode: "大学生创新创业项目", kind: "国家级创业项目", identity: "负责人", completed: false, name: "大创" }, 0],
    ["海外游学", "overseas" as PageId, { mode: "游学", name: "游学" }, 1],
    ["海外交换", "overseas" as PageId, { mode: "交换", name: "交换" }, 2],
    ["宿舍荣誉两次", "dorm" as PageId, { mode: "文明宿舍", count: 2 }, 4],
  ])("%s", (_label, page, form, expectedScore) => {
    expect(calculateBonus(page, form).score).toBeCloseTo(expectedScore);
  });

  it("D类竞赛不能误填到文体活动", () => {
    const result = calculateBonus("culture", { mode: "文体比赛或活动", name: "江南大学未来教师技能大赛" });
    expect(result.validationMessage).toContain("D 类学科竞赛");
  });

  it("新增认定学生组织按文件分值80%", () => {
    const result=calculateBonus("cadre", { mode: "新增认定学生组织（按文件80%）", fileScore: 5, name: "校青年志愿者协会" });
    expect(result.score).toBe(4);
    expect(result.level).toBe("校青年志愿者协会");
  });

  it("兴趣类社团不加分", () => {
    expect(calculateBonus("cadre", { mode: "兴趣类社团", name: "兴趣社团" }).score).toBe(0);
  });

  it("论文第四作者及以后改为学院认定而不是自动判0分", () => {
    const result=calculateBonus("research",{mode:"学术论文",journal:"CSSCI",rank:"第四作者及以后",manualScore:2,basis:"学院认定2分",name:"论文"});
    expect(result.score).toBe(2);
    expect(result.manual).toBe(true);
    expect(result.basis).toBe("学院认定2分");
  });
});
