import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppTextInput, Pill, PrimaryButton } from './components';
import { colors, radius, spacing } from '../theme';

export function SettlementDatePicker({value,onChange,label,allowEmpty=false}:{value:string;onChange:(date:string)=>void;label:string;allowEmpty?:boolean}) {
  const [open,setOpen]=useState(false),[month,setMonth]=useState((value||new Date().toLocaleDateString('sv-SE')).slice(0,7));
  const [manual,setManual]=useState(value);
  const [error,setError]=useState('');
  const [year,number]=month.split('-').map(Number);
  const title=new Date(year,number-1,1).toLocaleDateString('en-GB',{month:'long',year:'numeric'});
  const offset=(new Date(year,number-1,1).getDay()+6)%7,days=new Date(year,number,0).getDate();
  function shift(delta:number) {const d=new Date(year,number-1+delta,1);setMonth(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);}
  const choose=(date:string)=>{
    if (!(allowEmpty&&!date) && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date<'1900-01-01' || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date)) {
      setError("Enter a valid date in the format YYYY-MM-DD.");return;
    }
    setError('');onChange(date);setOpen(false);
  };
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.input} onPress={()=>{setMonth((value||new Date().toLocaleDateString('sv-SE')).slice(0,7));setManual(value);setError('');setOpen(true);}}><Text style={styles.text}>{value?value.split('-').reverse().join('.'):"From the beginning of records"} ▾</Text></Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={()=>setOpen(false)}><View style={styles.overlay}><Pressable style={styles.backdrop} accessibilityLabel="Close the calendar" onPress={()=>setOpen(false)} />
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}><Text style={styles.title}>{label}</Text>
        <View style={styles.row}><Pill label="‹" onPress={()=>shift(-1)} /><Text style={styles.text}>{title}</Text><Pill label="›" onPress={()=>shift(1)} /></View>
        <View style={styles.grid}>{['P','U','S',"Ch",'P','S','N'].map((day,i)=><View key={`header-${i}`} style={styles.cell}><Text style={styles.meta}>{day}</Text></View>)}</View>
        <View style={styles.grid}>{Array.from({length:offset+days},(_,i)=>{const day=i-offset+1;if(day<1)return <View key={i} style={styles.cell} />;const date=`${month}-${String(day).padStart(2,'0')}`;return <Pressable key={i} style={[styles.cell,date===value?styles.selected:null]} accessibilityRole="button" accessibilityLabel={date.split('-').reverse().join('.')} onPress={()=>choose(date)}><Text style={[styles.text,date===value?styles.selectedText:null]}>{day}</Text></Pressable>;})}</View>
        <Pill label="Today" onPress={()=>choose(new Date().toLocaleDateString('sv-SE'))} />
        {allowEmpty?<Pill label="From the beginning of records" onPress={()=>choose('')} />:null}
        <Text style={styles.meta}>Or enter the date (YYYY-MM-DD)</Text><AppTextInput value={manual} onChangeText={setManual} placeholder="2026-10-07" accessibilityLabel="Manual date" />
        {error?<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>:null}
        <PrimaryButton label="Choose a date" onPress={()=>choose(manual)} /><Pill label="Cancel" onPress={()=>setOpen(false)} />
      </ScrollView></View></Modal>
  </>;
}
const styles=StyleSheet.create({
  input:{padding:14,borderRadius:radius.md,backgroundColor:colors.input,minHeight:48},text:{color:colors.textStrong,fontSize:15},meta:{color:colors.textMuted,fontSize:13},
  overlay:{flex:1,justifyContent:'flex-end'},backdrop:{...StyleSheet.absoluteFillObject,backgroundColor:'rgba(0,0,0,0.45)'},sheet:{maxHeight:'90%',backgroundColor:colors.surface,borderTopLeftRadius:20,borderTopRightRadius:20},content:{padding:20,paddingBottom:28,gap:spacing.md},title:{fontSize:20,fontWeight:'700',color:colors.textStrong},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},grid:{flexDirection:'row',flexWrap:'wrap'},cell:{width:'14.28%',minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:8},selected:{backgroundColor:colors.ink},selectedText:{color:'#fff'},
});
