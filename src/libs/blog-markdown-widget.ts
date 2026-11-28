import {editMarkdown} from './blog-markdown.mjs'

export function registerMarkdownWidget(CMS: any, h: any, createClass: any) {
  const tools = [
    ['bold','粗体'],['italic','斜体'],['strike','删除线'],['heading','标题'],
    ['quote','引用'],['code','代码'],['link','链接'],['image','图片'],
    ['unordered','无序列表'],['ordered','有序列表'],['inline-math','行内公式'],['math','独立公式'],
  ]
  const icons: Record<string, string> = {
    bold:'M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z',
    italic:'M11 4h8M5 20h8M15 4 9 20',
    strike:'M17 5c-1-1-3-2-5-2-3 0-5 2-5 4 0 2 2 3 5 4M4 12h16M7 18c1 2 3 3 5 3 3 0 5-2 5-4 0-1-1-2-2-2',
    heading:'M4 5v14M14 5v14M4 12h10M18 14h3v5h-3v-1',
    quote:'M4 7h6v6H4zm10 0h6v6h-6zM10 13c0 4-2 5-5 5m15-5c0 4-2 5-5 5',
    code:'m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
    link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    image:'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M7 7h.01',
    unordered:'M9 6h12M9 12h12M9 18h12M3 6h.01M3 12h.01M3 18h.01',
    ordered:'M10 6h11M10 12h11M10 18h11M3 4h1v5M3 14c0-2 4-2 4 0 0 1-4 3-4 5h4',
    'inline-math':'M15 3h-2c-2 0-3 2-3 4L8 17c0 2-1 4-3 4H3M6 9h9m1 6 5 6m0-6-5 6',
    math:'M5 4h14v3M19 20H5l8-8-8-8M19 17v3',
  }
  const icon = (action: string) => h('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:icons[action]}))
  CMS.registerWidget('roy-select', createClass({render(){const props=this.props;return h('select',{id:props.forID,value:props.value || '',onChange:(event: any)=>props.onChange(event.target.value)},...props.field.get('options').toJS().map((option: any)=>h('option',{key:option.value,value:option.value},option.label)))}}))
  // A fresh UUID is attached only when the author explicitly asks to notify.
  CMS.registerWidget('roy-update-notice', createClass({
    getInitialState(){return {pending:null,previous:null}},
    render(){
      const selected=this.state.pending!==null&&this.props.value===this.state.pending
      return h('div',{className:'admin-update-notice'},
        h('p',{className:'admin-update-notice-help'},'编辑已发布文章时，可选择通知订阅用户。仅在文章正式发布后发送；新文章仍使用原有通知规则。'),
        h('div',{className:'admin-update-notice-buttons'},
          h('button',{type:'button',className:'admin-update-notice-arm','aria-pressed':selected,onClick:()=>{
            const requestId=crypto.randomUUID()
            this.setState({pending:requestId,previous:this.state.pending!==null?this.state.previous:(this.props.value||'')})
            this.props.onChange(requestId)
          }},selected?'✓ 已选择本次更新通知':'🔔 本次更新通知订阅用户'),
          selected?h('button',{type:'button',className:'admin-update-notice-cancel',onClick:()=>{
            this.props.onChange(this.state.previous||'')
            this.setState({pending:null,previous:null})
          }},'取消通知'):null),
        selected?h('p',{className:'admin-update-notice-status',role:'status'},'已选择：保存并发布这次修改，网站上线后发送更新邮件。'):null)
    }
  }))
  CMS.registerWidget('roy-markdown', createClass({
    getInitialState() { this.mediaID=crypto.randomUUID();return {panel:'',address:'',label:'',error:''} },
    shouldComponentUpdate() { return true },
    componentDidUpdate() {
      const url=this.props.mediaPaths?.get(this.mediaID)
      if(url&&url!==this.insertedMedia){
        this.insertedMedia=url
        this.props.onRemoveInsertedMedia(this.mediaID)
        this.insert('image',{url,text:this.state.label});this.setState({panel:''})
      }
    },
    componentWillUnmount() { this.props.onRemoveMediaControl(this.mediaID) },
    remember() {
      if(this.input) this.selection = [this.input.selectionStart,this.input.selectionEnd]
    },
    insert(action: string, argument: any = '') {
      const value = this.props.value || ''
      const [start,end] = this.selection || [value.length,value.length]
      const result = editMarkdown(value,start,end,action,argument)
      this.props.onChange(result.value)
      this.selection = [result.start,result.end]
      requestAnimationFrame(() => {
        if(!this.input) return
        this.input.focus({preventScroll:true})
        this.input.setSelectionRange(result.start,result.end)
      })
    },
    activate(action: string) {
      if(action === 'image' || action === 'link') {
        const [start,end] = this.selection || [0,0]
        this.setState({panel:action,address:'',label:(this.props.value || '').slice(start,end),error:''})
      } else this.insert(action)
    },
    render() {
      const {panel,address,label,error} = this.state
      return h('div',{className:'admin-markdown'},
        h('div',{className:'admin-markdown-tools',role:'toolbar','aria-label':'正文工具'},
          ...tools.map(([action,text]) => h('button',{
            key:action,type:'button',title:text,'aria-label':text,
            onPointerDown:(event: PointerEvent) => { if(event.pointerType === 'mouse') event.preventDefault() },
            onClick:() => this.activate(action),
          },icon(action)))),
        panel ? h('div',{className:'admin-insert-panel',role:'group','aria-label':panel === 'image' ? '插入图片' : '插入链接'},
          h('label',{},panel === 'image' ? '图片说明' : '链接文字',h('input',{
            value:label,'aria-label':panel === 'image' ? '正文图片说明' : '链接文字',
            onChange:(e: any)=>this.setState({label:e.target.value}),
          })),
          panel === 'image' ? h('button',{
            type:'button',className:'admin-pick-body-image',onClick:()=>{
              this.insertedMedia=''
              this.props.onOpenMediaLibrary({controlID:this.mediaID,forImage:true,allowMultiple:false,value:'',field:this.props.field.set('widget','image')})
            },
          },'选择图片') : h('label',{},'链接地址',h('input',{
            type:'url',value:address,placeholder:'https://','aria-label':'链接地址',
            onChange:(e: any)=>this.setState({address:e.target.value}),
          })),
          error ? h('p',{role:'alert'},error) : null,
          h('div',{className:'admin-insert-actions'},
            panel === 'link' ? h('button',{type:'button',onClick:()=>{
              try{this.insert('link',{url:address,text:label});this.setState({panel:''})}
              catch(e){this.setState({error:(e as Error).message})}
            }},'插入链接') : null,
            h('button',{type:'button',onClick:()=>this.setState({panel:''})},'取消')),
        ) : null,
        h('textarea',{
          id:this.props.forID,ref:(input: HTMLTextAreaElement)=>{this.input=input},
          className:'admin-markdown-input',value:this.props.value || '',
          'aria-label':'正文',spellCheck:false,
          onSelect:()=>this.remember(),onBlur:()=>this.remember(),
          onChange:(e: any)=>{this.remember();this.props.onChange(e.target.value)},
        }),
      )
    },
  }))
}
