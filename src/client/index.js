/* Hand-authored DSH browser bundle. Keep this factory format: DSH loads it through __ModuleLoader__. */
window.__ModuleLoader__.load({
  id: 'dsh-skyforge',
  factory: function (require) {
    const React = require('react');
    const h = React.createElement;
    const API_KEY_REF = 'ARK_API_KEY';
    function ConfigPage({view,remote}) {
      const [configured,setConfigured]=React.useState(false);
      const [writable,setWritable]=React.useState(true);
      const [source,setSource]=React.useState('');
      const [draft,setDraft]=React.useState('');
      const [loading,setLoading]=React.useState(true);
      const [saving,setSaving]=React.useState(false);
      const [error,setError]=React.useState('');
      const [notice,setNotice]=React.useState('');
      async function refresh(){
        setLoading(true);setError('');
        try{const result=await remote.credentials.describe([API_KEY_REF]);if(!result.ok)throw new Error(result.error?.message||'读取密钥状态失败');const info=result.value?.[API_KEY_REF];if(!info)throw new Error('凭据状态响应缺少 ARK_API_KEY。');setConfigured(Boolean(info.configured));setWritable(Boolean(info.writable));setSource(info.source||'');}
        catch(err){setError(err?.message||String(err));}finally{setLoading(false);}
      }
      React.useEffect(()=>{
        let active=true;
        const run=async()=>{try{const result=await remote.credentials.describe([API_KEY_REF]);if(!result.ok)throw new Error(result.error?.message||'读取密钥状态失败');const info=result.value?.[API_KEY_REF];if(!info)throw new Error('凭据状态响应缺少 ARK_API_KEY。');if(!active)return;setConfigured(Boolean(info.configured));setWritable(Boolean(info.writable));setSource(info.source||'');setError('');}catch(err){if(active)setError(err?.message||String(err));}finally{if(active)setLoading(false);}};
        void run();
        const off=remote.$on?.('credentials/reference-updated',ref=>{if(ref===API_KEY_REF)void run();});
        return()=>{active=false;if(typeof off==='function')off();};
      },[]);
      async function save(event){event?.preventDefault?.();const value=draft.trim();if(!value){setError('请先输入 API Key。');return;}setSaving(true);setError('');setNotice('');try{const result=await remote.credentials.set(API_KEY_REF,value);if(!result.ok)throw new Error(result.error?.message||'保存 API Key 失败');setDraft('');setNotice('API Key 已安全保存到 DSH 本机凭据存储。');await refresh();}catch(err){setError(err?.message||String(err));}finally{setSaving(false);}}
      async function clear(){setSaving(true);setError('');setNotice('');try{const result=await remote.credentials.unset(API_KEY_REF);if(!result.ok)throw new Error(result.error?.message||'移除 API Key 失败');setDraft('');setNotice('已移除保存的 API Key。');await refresh();}catch(err){setError(err?.message||String(err));}finally{setSaving(false);}}
      if(view!=='page')return null;
      const panel={border:'1px solid var(--dsw-border, #333)',borderRadius:12,padding:18,marginTop:12};
      const muted={color:'var(--dsw-text-secondary, #999)',fontSize:13,lineHeight:1.6};
      const input={boxSizing:'border-box',width:'100%',minHeight:40,padding:'9px 12px',borderRadius:8,border:'1px solid var(--dsw-border, #555)',background:'var(--dsw-input, transparent)',color:'inherit',font:'inherit'};
      const button={minHeight:36,padding:'7px 14px',borderRadius:8,border:'1px solid var(--dsw-border, #555)',cursor:'pointer',font:'inherit'};
      return h('section',{style:{maxWidth:720,color:'var(--dsw-text, inherit)'}},
        h('div',{style:{display:'flex',alignItems:'center',gap:10,marginBottom:6}},h('span',{'aria-hidden':true,style:{fontSize:22}},'⚒'),h('h3',{style:{margin:0,fontSize:17,fontWeight:650}},'SkyForge 服务配置')),
        h('p',{style:muted},'配置 3D 生成服务的访问凭据。密钥保存在 DSH 本机凭据存储中，不会写入聊天记录、SkyForge 配置文件或 GitHub。'),
        h('div',{style:panel},
          h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,marginBottom:12}},h('strong',null,'火山方舟（Ark）'),h('span',{style:{fontSize:12,color:loading?'var(--dsw-text-secondary, #999)':configured?'#22a06b':'var(--dsw-text-secondary, #999)'}},loading?'读取状态…':configured?'● 已配置':'○ 未配置')),
          h('form',{onSubmit:save},
            h('label',{htmlFor:'skyforge-ark-api-key',style:{display:'block',fontSize:13,marginBottom:7}},'API Key'),
            h('input',{id:'skyforge-ark-api-key',type:'password',value:draft,autoComplete:'new-password',spellCheck:false,placeholder:configured?'已保存（不会回显）；输入新值可替换':'粘贴火山方舟 API Key',disabled:loading||saving||!writable,onChange:event=>setDraft(event.target.value),style:input}),
            h('p',{style:muted},writable?'密钥只写入本机凭据存储。保存后不会再次显示明文；可随时替换或移除。':'当前密钥来自只读来源：'+(source||'环境配置')+'。请在对应的启动环境中修改。'),
            h('div',{style:{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}},
              h('button',{type:'submit',disabled:loading||saving||!writable||!draft.trim(),style:{...button,background:'var(--dsw-accent, #2563eb)',color:'#fff',borderColor:'transparent',opacity:loading||saving||!writable||!draft.trim()?0.55:1}},saving?'保存中…':'保存 API Key'),
              configured&&writable?h('button',{type:'button',disabled:loading||saving,onClick:clear,style:button},'移除密钥'):null,
              h('button',{type:'button',disabled:loading||saving,onClick:refresh,style:button},'刷新状态')
            )
          )
        ),
        h('div',{style:{...panel,marginTop:12}},h('strong',null,'模型与文件'),h('p',{style:muted},'当前接入 Seed3D 2.0、Hyper3D Gen2、Hitem3D 2.0。模型默认下载到用户目录下的 SkyForgeAssets 文件夹；也可以通过 SKYFORGE_OUTPUT_DIR 环境变量指定目录。')),
        error?h('p',{role:'alert',style:{color:'#e05252',fontSize:13}},error):null,
        notice?h('p',{role:'status',style:{color:'#22a06b',fontSize:13}},notice):null
      );
    }
    return {
      inject:['slots','remote','remote.credentials'],
      apply:function(ctx){
        const remote=ctx.remote;
        ctx.slots.inject('plugins.bundle.config',function(){
          ctx.slots.register({name:'plugins.bundle.config',key:'dsh-skyforge',locale:'skyforge'},function(props){return h(ConfigPage,{...props,remote});});
        });
      }
    };
  }
});
