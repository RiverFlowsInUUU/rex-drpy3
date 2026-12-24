var rule = {
    title: 'huyazy(js片段)',
    host: 'https://huyazy.com',
    homeUrl: '/api.php/provide/vod?ac=detail',
    searchUrl: '/api.php/provide/vod?ac=detail&wd=**&pg=fypage',
    detailUrl: '/api.php/provide/vod?ac=detail&ids=fyid',
    searchable: 1, quickSearch: 1, filterable: 1,
    play_parse: false,
    lazy: '',
    url: '/api.php/provide/vod?ac=detail&t=fyclass&pg=fypage',
    class_name: '电影&连续剧&综艺&动漫',
    class_url: '1&2&3&4',
    一级: `js:
        let list = JSON.parse(await request(input)).list || [];
        let d = [];
        list.forEach(function (it) { d.push({ title: it.vod_name, img: it.vod_pic, desc: it.vod_remarks, url: it.vod_id }); });
        setResult(d);
    `,
    二级: `js:
        let list = JSON.parse(await request(input)).list || [];
        if (list.length) { VOD = list[0]; }
    `,
    搜索: `js:
        let list = JSON.parse(await request(input)).list || [];
        let d = [];
        list.forEach(function (it) { d.push({ title: it.vod_name, img: it.vod_pic, desc: it.vod_remarks, url: it.vod_id }); });
        setResult(d);
    `
};
