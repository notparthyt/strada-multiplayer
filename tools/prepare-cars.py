import bpy
from pathlib import Path
from mathutils import Vector, Matrix

ROOT=Path(r"E:\Strada")
OUT=ROOT/"public"/"cars"
OUT.mkdir(parents=True,exist_ok=True)

sources=[
    ("mclaren-p1-gtr","McLaren P1 GTR",Path(r"D:\Downloads\free_mclaren_p1_gtr.glb"),.38),
    ("toyota-supra","Toyota GR Supra",Path(r"D:\Downloads\toyota_gr_supra.glb"),.34),
    ("bmw-m4-gt3","BMW M4 GT3 Evo",Path(r"D:\Downloads\2025_bmw_m4_gt3_evo_g82.glb"),.42),
]

def bounds(objects):
    points=[]
    for o in objects:
        if o.type!="MESH":continue
        points.extend(o.matrix_world@Vector(corner) for corner in o.bound_box)
    return Vector((min(p.x for p in points),min(p.y for p in points),min(p.z for p in points))),Vector((max(p.x for p in points),max(p.y for p in points),max(p.z for p in points)))

def material(name,rgba,metal=.15,rough=.38):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color=rgba
    m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value=rgba
    p.inputs["Metallic"].default_value=metal
    p.inputs["Roughness"].default_value=rough
    return m

def add_driver(root_name):
    suit=material("StradaDriverSuit",(0.025,.055,.09,1),.05,.58)
    helmet=material("StradaDriverHelmet",(0.72,.045,.025,1),.12,.32)
    black=material("StradaDriverHardware",(0.018,.018,.02,1),.45,.26)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,radius=.095,location=(0,.74,.95))
    head=bpy.context.object;head.name=f"{root_name}_DRIVER_HEAD";head.data.materials.append(helmet)

    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,.62,.63))
    torso=bpy.context.object;torso.name=f"{root_name}_DRIVER_TORSO";torso.scale=(.25,.18,.34);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    torso.data.materials.append(suit)

    for name,x,y,z in (
        ("DRIVER_ARM_L",-0.19,.55,.67),
        ("DRIVER_ARM_R",0.19,.55,.67),
    ):
        bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=.045,depth=.35,location=(x,y,z),rotation=(1.18,0,(.38 if x<0 else -.38)))
        arm=bpy.context.object;arm.name=f"{root_name}_{name}";arm.data.materials.append(suit)

    bpy.ops.object.armature_add(enter_editmode=True,location=(0,.62,.42))
    armature=bpy.context.object;armature.name=f"{root_name}_DRIVER_RIG"
    edit=armature.data.edit_bones
    root=edit[0];root.name="ROOT";root.head=(0,.62,.38);root.tail=(0,.62,.62)
    torso_b=edit.new("TORSO");torso_b.head=(0,.62,.62);torso_b.tail=(0,.62,.82);torso_b.parent=root
    head_b=edit.new("HEAD");head_b.head=(0,.74,.82);head_b.tail=(0,.74,.98);head_b.parent=torso_b
    for name,bone_head,bone_tail in (
        ("ARM_L",(-.12,.60,.70),(-.24,.48,.68)),
        ("ARM_R",(.12,.60,.70),(.24,.48,.68)),
    ):
        bone=edit.new(name);bone.head=bone_head;bone.tail=bone_tail;bone.parent=torso_b
    bpy.ops.object.mode_set(mode='OBJECT')

    for o in (head,torso):
        mod=o.modifiers.new("DriverRig","ARMATURE");mod.object=armature
        vg=o.vertex_groups.new(name="HEAD" if o==head else "TORSO")
        vg.add(list(range(len(o.data.vertices))),1,"REPLACE")

def native_wheel_pivots(slug):
    prefixes={
        "mclaren-p1-gtr":("FL","FR","RL","RR"),
        "toyota-supra":("FL","FR","RL","RR"),
        "bmw-m4-gt3":("FL","FR","RL","RR"),
    }
    candidates={"FL":[],"FR":[],"RL":[],"RR":[]}
    for o in bpy.context.scene.objects:
        if o.type!="MESH":continue
        name=o.name.lower()
        if slug=="bmw-m4-gt3":
            if "polySurface1" in o.name or "fl" in name or "_l_" in name and "0000" in name and "-0.019" not in name:
                if "rear" not in name and "rl" not in name:candidates["FL"].append(o)
            if "polysurface324" in name or "fr" in name:candidates["FR"].append(o)
            if "polySurface647" in name or "rl" in name or "rear_l" in name:candidates["RL"].append(o)
            if "polySurface999" in name or "rr" in name or "rear_r" in name:candidates["RR"].append(o)
        elif slug=="toyota-supra":
            if "wheel_01_lf" in name:candidates["FL"].append(o)
            elif "wheel_01_rf" in name:candidates["FR"].append(o)
            elif "wheel_01_lr" in name:candidates["RL"].append(o)
            elif "wheel_01_rr" in name:candidates["RR"].append(o)
        else:
            ps=[o.matrix_world@Vector(c) for c in o.bound_box]
            mn=Vector((min(p.x for p in ps),min(p.y for p in ps),min(p.z for p in ps)))
            mx=Vector((max(p.x for p in ps),max(p.y for p in ps),max(p.z for p in ps)))
            center=(mn+mx)*.5
            size=mx-mn
            if abs(center.x)>.45 and abs(center.y)>.75 and size.z<.42:
                candidates["FL" if center.x<0 and center.y<0 else "FR" if center.x>0 and center.y<0 else "RL" if center.x<0 else "RR"].append(o)
    pivot_world={}
    for wheel,objects in candidates.items():
        if not objects:continue
        points=[]
        for o in objects:
            points.extend(o.matrix_world@Vector(c) for c in o.bound_box)
        mn=Vector((min(p.x for p in points),min(p.y for p in points),min(p.z for p in points)))
        mx=Vector((max(p.x for p in points),max(p.y for p in points),max(p.z for p in points)))
        pivot_world[wheel]=(mn+mx)*.5
    for wheel,location in pivot_world.items():
        bpy.ops.object.empty_add(type="CIRCLE",radius=.34,location=location)
        pivot=bpy.context.object;pivot.name=f"{slug}_WHEEL_{wheel}"
        for o in candidates[wheel]:
            o.parent=pivot
    if slug=="mclaren-p1-gtr" and not pivot_world:
        tire_path=r"D:\Downloads\f1_tyre.glb"
        rim_path=r"D:\Downloads\mclaren_rim_lo.glb"
        wheel_positions=[(-1.58,-1.48,"FR_L"),(1.58,-1.48,"FR_R"),(-1.58,1.48,"RR_L"),(1.58,1.48,"RR_R")]
        for x,y,name in wheel_positions:
            bpy.ops.object.empty_add(type="CIRCLE",radius=.38,location=(x,y,-.75))
            pivot=bpy.context.object;pivot.name=f"{slug}_WHEEL_{name}"
            before=set(bpy.context.scene.objects)
            bpy.ops.import_scene.gltf(filepath=tire_path)
            tire_objects=[o for o in bpy.context.scene.objects if o not in before and o.type=="MESH"]
            tire=tire_objects[-1] if tire_objects else None
            if tire:
                tire.name=f"{slug}_NATIVE_TIRE_{name}"
                tire.scale=(.82,.82,.82)
                ps=[tire.matrix_world@Vector(c) for c in tire.bound_box]
                mn=Vector((min(p.x for p in ps),min(p.y for p in ps),min(p.z for p in ps)))
                mx=Vector((max(p.x for p in ps),max(p.y for p in ps),max(p.z for p in ps)))
                tire.location-=((mn+mx)*.5)
                tire.parent=pivot
            before=set(bpy.context.scene.objects)
            bpy.ops.import_scene.gltf(filepath=rim_path)
            rim_objects=[o for o in bpy.context.scene.objects if o not in before and o.type=="MESH"]
            rim=max(rim_objects,key=lambda o:len(o.data.polygons))
            rim.name=f"{slug}_NATIVE_RIM_{name}"
            rim.scale=(1.55,1.55,1.55)
            ps=[rim.matrix_world@Vector(c) for c in rim.bound_box]
            mn=Vector((min(p.x for p in ps),min(p.y for p in ps),min(p.z for p in ps)))
            mx=Vector((max(p.x for p in ps),max(p.y for p in ps),max(p.z for p in ps)))
            rim.location-=((mn+mx)*.5)
            rim.parent=pivot
    return pivot_world

for slug,label,path,ratio in sources:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))

    meshes=[o for o in bpy.context.scene.objects if o.type=="MESH"]
    for o in meshes:
        if len(o.data.polygons)<4:continue
        mod=o.modifiers.new("LowEndDecimate","DECIMATE")
        mod.ratio=ratio
        mod.use_collapse_triangulate=True
        bpy.context.view_layer.objects.active=o
        try:bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError:pass

    mn,mx=bounds(bpy.context.scene.objects)
    center=(mn+mx)*.5
    size=mx-mn
    length=max(size.x,size.y,size.z)
    scale=4.70/length

    root=bpy.data.objects.new(slug+"_ROOT",None)
    bpy.context.collection.objects.link(root)
    top=[o for o in bpy.context.scene.objects if o!=root and o.parent is None]
    for o in top:
        world=o.matrix_world.copy()
        o.parent=root
        o.matrix_world=world
    root.location=-center
    root.scale=(scale,scale,scale)
    bpy.context.view_layer.update()

    # The source files use different author axes. Rotate the whole root until
    # the broad side-to-side axis is X and the driving length is Y, then export
    # for Three/Y-up with forward on -Z.
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.scene.cursor.location=(0,0,0)
    native_wheel_pivots(slug)
    add_driver(slug)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(OUT/f"{slug}.glb"),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_animations=False,
        export_skins=True,
        export_extras=True,
        export_draco_mesh_compression_enable=False,
    )
    print("EXPORTED",OUT/f"{slug}.glb")
