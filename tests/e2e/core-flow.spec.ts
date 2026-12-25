import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, statSync } from "node:fs";

async function navigateToSection(page: Page, name: RegExp) {
  const menu = page.getByRole("button", { name: /查看目录/ });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("navigation", { name: "填写目录" }).getByRole("button", { name }).click();
}

async function enterSite(page: Page) {
  await page.goto("/");
  await page.getByLabel(/我已阅读并理解以上说明/).check();
  await page.getByPlaceholder("请输入访问码").fill("demo");
  await page.getByRole("button", { name: "进入网站" }).click();
}

async function acceptTerms(page: Page) {
  await page.getByLabel(/我已阅读并理解以上说明/).check();
}

test("改版页面不横向溢出，手机目录选择后收起", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("设计与维护：袁一文")).toBeVisible();
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await noOverflow();
  await enterSite(page);
  await noOverflow();
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基础分/);
  await noOverflow();
  if ((page.viewportSize()?.width || 1440) <= 760) {
    await expect(page.getByRole("navigation", { name: "填写目录" })).toBeHidden();
    await expect(page.getByRole("button", { name: /查看目录/ })).toHaveAttribute("aria-expanded", "false");
  }
  await navigateToSection(page, /汇总与导出/);
  await expect(page.locator(".summary-base .mini-score")).toHaveCount(4);
  await expect(page.locator(".maintainer")).not.toContainText("QQ");
  await noOverflow();
});

test("访问码、新用户入口和两种填写方式可用", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("本工具目前为测试版")).toBeVisible();
  await expect(page.getByRole("button", { name: "进入网站" })).toBeDisabled();
  await acceptTerms(page);
  await page.getByPlaceholder("请输入访问码").fill("0000");
  await page.getByRole("button", { name: "进入网站" }).click();
  await expect(page.getByText("访问码不正确")).toBeVisible();

  await page.getByPlaceholder("请输入访问码").fill("demo");
  await page.getByRole("button", { name: "进入网站" }).click();
  await expect(page.getByRole("heading", { name: "选择适合你的填写方式" })).toBeVisible();
  await expect(page.getByRole("button", { name: /开始引导填写/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /进入完整表单/ })).toBeVisible();
});

test("引导中选择有项目后，第一问可以返回类别判断", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("assessment-guide-stage", "competition"));
  await acceptTerms(page);
  await page.getByPlaceholder("请输入访问码").fill("demo");
  await page.getByRole("button", { name: "进入网站" }).click();
  await page.getByRole("button", { name: /开始引导填写/ }).click();

  await expect(page.getByRole("heading", { name: "你有学科竞赛相关经历吗？" })).toBeVisible();
  await page.getByRole("button", { name: /有，继续填写/ }).click();
  await expect(page.getByRole("heading", { name: "这项比赛是什么时候获奖的？" })).toBeVisible();
  await page.getByRole("button", { name: "← 上一问" }).click();
  await expect(page.getByRole("heading", { name: "你有学科竞赛相关经历吗？" })).toBeVisible();
});

test("完整表单填写后刷新可恢复记录", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基本信息/);
  await page.getByLabel("班级 *").fill("自动化测试班");
  await page.getByLabel("姓名 *").fill("测试同学");
  await page.getByLabel("学号 *").fill("20260001");
  await page.waitForTimeout(600);

  await page.reload();
  await acceptTerms(page);
  await page.getByPlaceholder("请输入访问码").fill("demo");
  await page.getByRole("button", { name: "进入网站" }).click();
  await expect(page.getByRole("heading", { name: "要接着上次填写吗？" })).toBeVisible();
  await expect(page.getByText("自动化测试班 · 测试同学 · 20260001")).toBeVisible();
});

test("证明图片可以上传、预览和删除", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基础分/);
  const studyStyleHelp = page.locator(".study-style-help");
  await expect(studyStyleHelp).toBeVisible();
  await expect(studyStyleHelp).toContainText("良师益言");
  await expect(studyStyleHelp).toContainText("知行沙龙");
  await expect(studyStyleHelp).toContainText("你问我答");
  const picker = page.locator('input[type="file"]').first();
  await picker.setInputFiles("public/og.png");
  await expect(page.getByAltText(/证明图片1：og\.png/)).toBeVisible();
  await page.getByRole("button", { name: "删除" }).first().click();
  await expect(page.getByAltText(/证明图片1：og\.png/)).toHaveCount(0);
});

test("明确填写0次学风活动后仍显示规则计算所得4分", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基础分/);
  await expect(page.locator(".mini-score").first()).toContainText("未填写");
  const activities = page.getByLabel("符合要求的活动次数");
  await activities.fill("0");
  await activities.blur();
  await expect(page.locator(".mini-score").first()).toContainText("4.0/10");
  await expect(page.locator(".base-grid .auto-score").first()).toContainText("4 分");
});

test("完整引导确认默认0次后计4分并可走到最终汇总", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /开始引导填写/ }).click();
  await page.locator(".guide-input").fill("引导测试班");
  await page.getByRole("button", { name: /保存并进入下一问/ }).click();
  await page.locator(".guide-input").fill("引导同学");
  await page.getByRole("button", { name: /保存并进入下一问/ }).click();
  await page.locator(".guide-input").fill("20260000");
  await page.getByRole("button", { name: /保存并进入下一问/ }).click();

  await expect(page.getByRole("heading", { name: /多少次符合要求的学风活动/ })).toBeVisible();
  await expect(page.locator(".auto-score")).toContainText("4 分");
  await page.getByRole("button", { name: /保存并进入下一问/ }).click();
  await page.getByRole("button", { name: /保存并进入下一问/ }).click();
  await page.getByRole("button", { name: /保存并进入下一问/ }).click();
  await page.getByRole("button", { name: /保存并进入下一问/ }).click();

  for (let index = 0; index < 10; index += 1) {
    await page.getByRole("button", { name: "没有，进入下一类" }).click();
  }
  await expect(page.getByRole("heading", { name: "汇总检查与导出" })).toBeVisible();
  await expect(page.locator(".hero-total")).toContainText("4.0");
});

test("首次入口没有明显的自动无障碍错误", async ({ page }) => {
  await enterSite(page);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("全部加分类从第一问都能返回是否有该项目", async ({ page }) => {
  const stages = ["competition", "research", "certificate", "practice", "cadre", "culture", "dorm", "overseas", "other", "custom"];
  for (const stage of stages) {
    await page.goto("/");
    await page.evaluate((value) => {
      localStorage.clear();
      localStorage.setItem("assessment-guide-stage", value);
    }, stage);
    await page.reload();
    await acceptTerms(page);
    await page.getByPlaceholder("请输入访问码").fill("demo");
    await page.getByRole("button", { name: "进入网站" }).click();
    await page.getByRole("button", { name: /开始引导填写/ }).click();
    const categoryHeading = page.getByRole("heading", { name: /你有.+相关经历吗？/ });
    await expect(categoryHeading).toBeVisible();
    const headingText = await categoryHeading.textContent();
    await page.getByRole("button", { name: /有，(继续填写|查看或继续添加)/ }).click();
    await page.getByRole("button", { name: "← 上一问" }).click();
    await expect(page.getByRole("heading", { name: headingText || "" })).toBeVisible();
  }
});

test("单处证明图片最多保留5张并可逐张删除", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基础分/);
  const picker = page.locator('input[type="file"]').first();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  await picker.setInputFiles(Array.from({ length: 5 }, (_, index) => ({ name: `证明${index + 1}.png`, mimeType: "image/png", buffer: png })));
  const firstPicker = page.locator(".proof-pick").first();
  await expect(firstPicker.locator("figure")).toHaveCount(5);
  await expect(picker).toBeDisabled();
  await firstPicker.getByRole("button", { name: "删除" }).first().click();
  await expect(firstPicker.locator("figure")).toHaveCount(4);
  await expect(picker).toBeEnabled();
});

test("非图片证明会被拒绝并明确提示", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基础分/);
  const picker = page.locator('input[type="file"]').first();
  await picker.setInputFiles({ name: "错误材料.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
  await expect(page.getByRole("alert")).toContainText("不是图片");
  await expect(page.locator(".proof-pick").first().locator("figure")).toHaveCount(0);
});

test("数值超出允许范围时失焦后自动纠正", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基础分/);
  const dorm = page.getByLabel("第一学期平均分");
  await dorm.fill("125");
  await dorm.blur();
  await expect(dorm).toHaveValue("100");
  const activity = page.getByLabel("符合要求的活动次数");
  await activity.fill("-3");
  await activity.blur();
  await expect(activity).toHaveValue("0");
});

test("基本信息不完整时不能导出Word", async ({ page }) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /汇总与导出/);
  await expect(page.getByText("请先填写班级、姓名和学号。")).toBeVisible();
  await expect(page.getByRole("button", { name: /生成 学号姓名\.docx/ })).toBeDisabled();
});

test("损坏的本地文字记录不会阻塞进入网站", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("assessment-v1", "{损坏内容"));
  await page.reload();
  await acceptTerms(page);
  await page.getByPlaceholder("请输入访问码").fill("demo");
  await page.getByRole("button", { name: "进入网站" }).click();
  await expect(page.getByRole("heading", { name: "选择适合你的填写方式" })).toBeVisible();
});

test("重复项目只计最高分且总加分执行30分上限", async ({ page }) => {
  const persisted = {
    className: "边界测试班", name: "测试同学", studentId: "20260999",
    base: { activities: 0, volunteer: 0, dorm1: 0, dorm2: 0, appliance: 0, criticism: 0, secondHours: 0, grade: "大二", winter: false, summer: false, practiceCount: 0, total200: false },
    baseRemarks: { activity: "", labor: "", dorm: "", second: "" },
    entries: [
      { id: "low", page: "competition", name: "挑战杯（校赛）", date: "2026-05", level: "D类", award: "二等奖", score: 2, basis: "测试" },
      { id: "high", page: "competition", name: "挑战杯校赛", date: "2026-06", level: "D类", award: "特等奖", score: 4, basis: "测试" },
      ...["certificate", "practice", "cadre", "culture", "dorm", "overseas", "other"].map((section, index) => ({ id: `cap-${index}`, page: section, name: `高分项目${index}`, date: "2026-06", level: "国家级", award: "一等奖", score: 20, basis: "边界测试" })),
    ], completed: [],
  };
  await page.addInitScript((data) => localStorage.setItem("assessment-v1", JSON.stringify(data)), persisted);
  await enterSite(page);
  await page.getByRole("button", { name: /查看已有汇总/ }).click();
  await expect(page.getByText(/检测到同名项目或学生干部任职规则冲突/)).toBeVisible();
  await expect(page.locator(".hero-total small")).toContainText("加分 30.0");
  await expect(page.getByText("不重复计入").first()).toBeVisible();
});

test("电脑端生成的Word包含身份、经历和三张汇总表", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "仅在电脑下载环境核对文件内容");
  const persisted = {
    className: "自动化测试班", name: "测试同学", studentId: "20260001",
    base: { activities: 3, volunteer: 5, dorm1: 90, dorm2: 90, appliance: 0, criticism: 0, secondHours: 40, grade: "大二", winter: true, summer: true, practiceCount: 0, total200: false },
    baseRemarks: { activity: "", labor: "", dorm: "", second: "" },
    entries: [{ id: "competition-1", page: "competition", name: "测试学科竞赛", date: "2026-05", level: "D类", award: "一等奖", score: 3, basis: "自动化测试依据", remark: "测试备注" }],
    completed: [],
  };
  await page.addInitScript((data) => localStorage.setItem("assessment-v1", JSON.stringify(data)), persisted);
  await enterSite(page);
  await page.getByRole("button", { name: /查看已有汇总/ }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /生成 20260001测试同学\.docx/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("20260001测试同学-创新与实践综测.docx");
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const xml = execFileSync("unzip", ["-p", filePath!, "word/document.xml"], { encoding: "utf8" });
  for (const text of ["自动化测试班", "测试同学", "20260001", "测试学科竞赛", "基础分汇总表", "加分明细汇总表", "综合得分汇总表"]) expect(xml).toContain(text);
});

test("手机端生成Word后提供保存和直接下载入口", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "desktop-edge", "仅检查手机保存入口");
  const persisted = {
    className: "手机测试班", name: "测试同学", studentId: "20260002",
    base: { activities: 0, volunteer: 0, dorm1: 0, dorm2: 0, appliance: 0, criticism: 0, secondHours: 0, grade: "大二", winter: false, summer: false, practiceCount: 0, total200: false },
    baseRemarks: { activity: "", labor: "", dorm: "", second: "" }, entries: [], completed: [],
  };
  await page.addInitScript((data) => localStorage.setItem("assessment-v1", JSON.stringify(data)), persisted);
  await enterSite(page);
  await page.getByRole("button", { name: /查看已有汇总/ }).click();
  await page.getByRole("button", { name: /生成 20260002测试同学\.docx/ }).click();
  await expect(page.getByRole("button", { name: /保存／分享 Word/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /直接下载 Word/ })).toBeVisible();
});

test("5张证明图片会实际写入电脑端Word", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "文件结构只需在电脑环境核对一次");
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基本信息/);
  await page.getByLabel("班级 *").fill("图片测试班");
  await page.getByLabel("姓名 *").fill("测试同学");
  await page.getByLabel("学号 *").fill("20260003");
  await navigateToSection(page, /基础分/);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  await page.locator('input[type="file"]').first().setInputFiles(Array.from({ length: 5 }, (_, index) => ({ name: `材料${index + 1}.png`, mimeType: "image/png", buffer: png })));
  await navigateToSection(page, /汇总与导出/);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /生成 20260003测试同学\.docx/ }).click();
  const filePath = await (await downloadPromise).path();
  const xml = execFileSync("unzip", ["-p", filePath!, "word/document.xml"], { encoding: "utf8" });
  expect(xml.match(/<w:drawing>/g)).toHaveLength(5);
});

test("横图竖图长图和长文字混合导出时保持图片比例", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "版式压力样本只生成一次");
  const longText="这是一条用于测试换行和分页的较长备注。".repeat(18);
  const persisted={className:"版式压力测试班",name:"测试同学",studentId:"20268888",base:{activities:3,volunteer:5,dorm1:96,dorm2:94,appliance:0,criticism:0,secondHours:40,grade:"大二",winter:true,summer:true,practiceCount:0,total200:false},baseRemarks:{activity:longText,labor:"",dorm:"",second:""},entries:Array.from({length:10},(_,index)=>({id:`long-${index}`,page:index%2?"culture":"research",name:`超长项目名称第${index+1}项-${"创新实践成果".repeat(10)}`,date:"2026-06",level:"院级",award:"一等奖",score:1,basis:"学院认定依据-"+longText,remark:longText})),completed:[]};
  await page.addInitScript(data=>localStorage.setItem("assessment-v1",JSON.stringify(data)),persisted);
  await enterSite(page);
  await page.getByRole("button",{name:/继续已有填写/}).click();
  await navigateToSection(page, /基础分/);
  const picker=page.locator('input[type="file"]').first();
  await picker.evaluate(async(input:HTMLInputElement)=>{const specs=[[1600,400],[400,1600],[320,2400],[2400,1800],[800,800]],transfer=new DataTransfer();for(const [width,height] of specs){const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;const context=canvas.getContext("2d")!;context.fillStyle="#eef2ff";context.fillRect(0,0,width,height);context.fillStyle="#4338ca";context.font=`${Math.max(24,Math.min(width,height)/8)}px sans-serif`;context.fillText(`${width}×${height}`,20,Math.min(height-20,100));const blob=await new Promise<Blob>(resolve=>canvas.toBlob(value=>resolve(value!),"image/png"));transfer.items.add(new File([blob],`尺寸-${width}x${height}.png`,{type:"image/png"}));}input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));});
  await expect(page.locator(".proof-pick").first().locator("figure")).toHaveCount(5);
  await navigateToSection(page, /汇总与导出/);
  const downloadPromise=page.waitForEvent("download");
  await page.getByRole("button",{name:/生成 20268888测试同学\.docx/}).click();
  const filePath=await(await downloadPromise).path();
  mkdirSync("test-results",{recursive:true});
  copyFileSync(filePath!,"test-results/word-layout-stress.docx");
  const xml=execFileSync("unzip",["-p",filePath!,"word/document.xml"],{encoding:"utf8"});
  expect(xml.match(/<w:drawing>/g)).toHaveLength(5);
  const extents=[...xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g)].map(match=>[Number(match[1]),Number(match[2])]);
  expect(extents).toHaveLength(5);
  expect(extents.some(([width,height])=>width>height*3)).toBe(true);
  expect(extents.some(([width,height])=>height>width*3)).toBe(true);
  expect(xml).toContain('w:orient="landscape"');
  expect(xml).toContain('w:gridCol w:w="6300"');
  expect(xml).toContain("详见前文");
});

test("多个项目各5张大图仍可生成Word", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "大图片压力测试只运行一次");
  test.setTimeout(300_000);
  await page.goto("/");
  const fixture = await page.evaluate(async () => {
    const makePhoto = async (index: number) => {
      const width = 2400, height = 1800;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      const image = context.createImageData(width, height);
      let seed = 0x12345678 + index * 997;
      for (let offset = 0; offset < image.data.length; offset += 4) {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        image.data[offset] = seed & 255;
        image.data[offset + 1] = (seed >>> 8) & 255;
        image.data[offset + 2] = (seed >>> 16) & 255;
        image.data[offset + 3] = 255;
      }
      context.putImageData(image, 0, 0);
      context.fillStyle = "rgba(255,255,255,.85)";
      context.fillRect(60, 60, 760, 150);
      context.fillStyle = "#111827";
      context.font = "64px sans-serif";
      context.fillText(`模拟手机原图 ${index + 1}`, 100, 155);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("图片生成失败")), "image/jpeg", .92));
      return new File([blob], `手机原图-${index + 1}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
    };
    const files: File[] = [];
    for (let index = 0; index < 5; index++) files.push(await makePhoto(index));
    const projectProofs: { name: string; type: string; file: File }[][] = [];
    for (let projectIndex = 0; projectIndex < 5; projectIndex++) {
      const proofs = [];
      for (let proofIndex = 0; proofIndex < files.length; proofIndex++) {
        const bitmap = await createImageBitmap(files[proofIndex]);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0); bitmap.close();
        context.fillStyle = `hsl(${projectIndex * 65} 70% 45%)`;
        context.fillRect(60, 230, 900, 120);
        context.fillStyle = "#fff"; context.font = "56px sans-serif";
        context.fillText(`项目 ${projectIndex + 1} · 材料 ${proofIndex + 1}`, 100, 310);
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("图片生成失败")), "image/jpeg", .92));
        const file = new File([blob], `项目${projectIndex + 1}-手机原图-${proofIndex + 1}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
        proofs.push({ name: file.name, type: file.type, file });
      }
      projectProofs.push(proofs);
    }
    const sections = ["competition", "research", "practice", "cadre", "culture"];
    const entries = sections.map((section, index) => ({
      id: `large-${index}`,
      page: section,
      name: `大图片压力测试项目${index + 1}`,
      date: "2026-06",
      level: "院级",
      award: "一等奖",
      score: 1,
      basis: "大图片与多图片自动化压力测试",
      remark: "每个项目附5张模拟手机原图",
      proofs: projectProofs[index],
    }));
    const snapshot = {
      className: "大图片压力测试班", name: "测试同学", studentId: "20269998",
      base: { activities: 0, volunteer: 0, dorm1: 0, dorm2: 0, appliance: 0, criticism: 0, secondHours: 0, grade: "大二", winter: false, summer: false, practiceCount: 0, total200: false, activityFilled: false, laborFilled: false, dormFilled: false, secondFilled: false },
      baseProofs: { activity: [], labor: [], dorm: [], second: [] }, baseRemarks: { activity: "", labor: "", dorm: "", second: "" }, entries, completed: [], savedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("innovation-assessment-local", 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("records")) request.result.createObjectStore("records"); };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, transaction = db.transaction("records", "readwrite");
        transaction.objectStore("records").put(snapshot, "app");
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });
    return { sourceBytes: entries.flatMap(entry => entry.proofs).reduce((sum, proof) => sum + proof.file.size, 0), width: 2400, height: 1800, projects: entries.length, images: entries.length * files.length };
  });
  await page.reload();
  await acceptTerms(page);
  await page.getByPlaceholder("请输入访问码").fill("demo");
  await page.getByRole("button", { name: "进入网站" }).click();
  await page.getByRole("button", { name: /查看已有汇总/ }).click();
  const startedAt = Date.now();
  const downloadPromise = page.waitForEvent("download", { timeout: 240_000 });
  await page.getByRole("button", { name: /生成 20269998测试同学\.docx/ }).click();
  const filePath = await (await downloadPromise).path();
  expect(filePath).toBeTruthy();
  mkdirSync("test-results", { recursive: true });
  const output = "test-results/word-large-images-stress.docx";
  copyFileSync(filePath!, output);
  const outputBytes = statSync(output).size;
  const xml = execFileSync("unzip", ["-p", output, "word/document.xml"], { encoding: "utf8" });
  expect(xml.match(/<w:drawing>/g)).toHaveLength(25);
  const mediaList = execFileSync("unzip", ["-Z1", output], { encoding: "utf8" }).split("\n").filter(name => /^word\/media\/.+\.jpg$/.test(name));
  expect(mediaList).toHaveLength(25);
  expect(outputBytes).toBeLessThan(fixture.sourceBytes * .6);
  console.log(JSON.stringify({ ...fixture, outputBytes, exportMs: Date.now() - startedAt }));
});

test("文字和图片在刷新及关闭重开后恢复，新的浏览器环境保持隔离", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "持久化与环境隔离只需核对一次");
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基本信息/);
  await page.getByLabel("班级 *").fill("恢复测试班");
  await page.getByLabel("姓名 *").fill("恢复测试同学");
  await page.getByLabel("学号 *").fill("20269997");
  await navigateToSection(page, /基础分/);
  await page.getByLabel("符合要求的活动次数").fill("2");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "恢复测试证明.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText(/恢复测试证明\.png/)).toBeVisible();
  await page.waitForTimeout(900);

  await page.reload();
  await acceptTerms(page);
  await page.getByPlaceholder("请输入访问码").fill("demo");
  await page.getByRole("button", { name: "进入网站" }).click();
  await page.getByRole("button", { name: /继续已有填写/ }).click();
  await navigateToSection(page, /基础分/);
  await expect(page.getByLabel("符合要求的活动次数")).toHaveValue("2");
  await expect(page.getByAltText(/恢复测试证明\.png/)).toBeVisible();

  const context = page.context();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto("/");
  await acceptTerms(reopened);
  await reopened.getByPlaceholder("请输入访问码").fill("demo");
  await reopened.getByRole("button", { name: "进入网站" }).click();
  await expect(reopened.getByText("恢复测试班 · 恢复测试同学 · 20269997")).toBeVisible();

  const isolatedContext = await browser.newContext();
  const isolated = await isolatedContext.newPage();
  await isolated.goto("http://127.0.0.1:4173/");
  await acceptTerms(isolated);
  await isolated.getByPlaceholder("请输入访问码").fill("demo");
  await isolated.getByRole("button", { name: "进入网站" }).click();
  await expect(isolated.getByRole("heading", { name: "选择适合你的填写方式" })).toBeVisible();
  await expect(isolated.getByText("恢复测试班 · 恢复测试同学 · 20269997")).toHaveCount(0);
  await isolatedContext.close();
});

test("README 样例：68 分并导出 Word", async ({ page }, testInfo) => {
  await enterSite(page);
  await page.getByRole("button", { name: /进入完整表单/ }).click();
  await navigateToSection(page, /基本信息/);
  await page.getByLabel("班级 *").fill("示例班");
  await page.getByLabel("姓名 *").fill("测试同学");
  await page.getByLabel("学号 *").fill("20260001");
  await navigateToSection(page, /基础分/);
  await page.getByLabel("符合要求的活动次数").fill("2");
  await page.getByLabel("志愿服务工时").fill("5");
  await page.getByLabel("第一学期平均分").fill("96");
  await page.getByLabel("第二学期平均分").fill("94");
  await page.getByLabel("年度第二课堂学时").fill("40");
  await page.getByLabel("已完成寒假实践").check();
  await page.getByLabel("已完成暑假实践").check();
  await navigateToSection(page, /汇总与导出/);
  await expect(page.locator(".hero-total strong")).toHaveText("68.0");
  if (testInfo.project.name === "desktop-edge") {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: "test-results/summary.png", animations: "disabled" });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /生成 20260001测试同学/ }).click();
    await (await download).saveAs("test-results/example.docx");
  }
});
