var rule = {
    title: '360zy直连(声明式)',
    host: 'https://360zy.com',
    homeUrl: '/api.php/provide/vod?ac=detail',
    searchUrl: '/api.php/provide/vod?ac=detail&wd=**&pg=fypage',
    detailUrl: '/api.php/provide/vod?ac=detail&ids=fyid',
    searchable: 1, quickSearch: 1, filterable: 1,
    play_parse: false,
    lazy: '',
    url: '/api.php/provide/vod?ac=detail&t=fyclass&pg=fypage',
    class_name: '电影&连续剧&综艺&动漫',
    class_url: '1&2&3&4',
    推荐: 'json:list;vod_name;vod_pic;vod_remarks;vod_id',
    一级: 'json:list;vod_name;vod_pic;vod_remarks;vod_id',
    二级: `js:
        VOD = JSON.parse(await request(input)).list[0];
    `,
    搜索: 'json:list;vod_name;vod_pic;vod_remarks;vod_id'
};
