var rule = {
    title: 'jszyapi直连(声明式)',
    host: 'https://jszyapi.com',
    homeUrl: '/api.php/provide/vod?ac=detail',
    searchUrl: '/api.php/provide/vod?ac=detail&wd=**&pg=fypage',
    detailUrl: '/api.php/provide/vod?ac=detail&ids=fyid',
    searchable: 1, quickSearch: 1, filterable: 1,
    play_parse: false,
    lazy: '',
    url: '/api.php/provide/vod?ac=detail&t=fyclass&pg=fypage',
    class_name: '动作片&喜剧片&国产剧&纪录片',
    class_url: '6&7&13&30',
    推荐: 'json:list;vod_name;vod_pic;vod_remarks;vod_id',
    一级: 'json:list;vod_name;vod_pic;vod_remarks;vod_id',
    二级: `js:
        VOD = JSON.parse(await request(input)).list[0];
    `,
    搜索: 'json:list;vod_name;vod_pic;vod_remarks;vod_id'
};
