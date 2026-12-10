import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectModel } from '@nestjs/mongoose';
import { User } from './schemas/user.schema';
import { Model } from 'mongoose';
import * as mongoose from 'mongoose';
import { hashPasswordHelper } from '@/helpers/helper';
import aqp from 'api-query-params';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { CreateAuthDto, VerifyAuthDto } from '@/auth/dto/create-auth.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name)
    private userModel: Model<User>,
  ) { }

  isEmailExist = async (email: string) => {
    const user = await this.userModel.exists({ email: email });
    if (user) return true;
    return false
  }

  async create(createUserDto: CreateUserDto) {
    const { name, email, password, phone, address, image } = createUserDto;

    //check email
    const isExist = await this.isEmailExist(email);
    if (isExist) {
      throw new BadRequestException(`Email đã tồn tại: ${email}. Vui lòng sử dụng email khác`);
    }

    //hash password
    const hashPassword = await hashPasswordHelper(password);
    const user = await this.userModel.create({
      name, email, password: hashPassword, phone, address, image
    })
    return {
      _id: user._id
    }
  }

  async findAll(query: string, current: number, pageSize: number) {
    const { filter, sort } = aqp(query);
    if (filter.current) delete filter.current; //bỏ current và pageSize khỏi filter query User
    if (filter.pageSize) delete filter.pageSize;

    if (!current) current = 1;
    if (!pageSize) pageSize = 10;

    const totalItems = (await this.userModel.find(filter)).length;
    const totalPages = Math.ceil(totalItems / pageSize);
    const skip = (current - 1) * (pageSize);

    const results = await this.userModel.find(filter)
      .limit(pageSize)
      .skip(skip)
      .select('-password')  //bỏ không select field password
      .sort(sort as any);

    return { results, totalPages };
  }

  findOne(id: number) {
    return `This action returns a #${id} user`;
  }

  async findByEmail(email: string) {
    return await this.userModel.findOne({ email: email });
  }

  async update(updateUserDto: UpdateUserDto) {
    const { _id, ...rest } = updateUserDto;
    const user = await this.userModel.findByIdAndUpdate(_id, rest, { new: true });
    return user;
  }

  async remove(id: string) {
    //validate id format
    if (!mongoose.isValidObjectId(id)) {
      throw new BadRequestException('ID không đúng định dạng');
    }

    return await this.userModel.deleteOne({ _id: id });
  }

  async register(createAuthDto: CreateAuthDto) {
    const { email, password, name } = createAuthDto;

    //check email
    const isExist = await this.isEmailExist(email);
    if (isExist) {
      throw new BadRequestException(`Email đã tồn tại: ${email}. Vui lòng sử dụng email khác`);
    }

    //hash password
    const hashPassword = await hashPasswordHelper(password);
    const codeId = uuidv4();
    const user = await this.userModel.create({
      name, email, password: hashPassword,
      isActive: false, //user should active account by email verification before login
      codeId: codeId, //code for email verification
      codeExpired: dayjs().add(5, 'minutes'), //code expired after 5 minutes
    })

    return {
      _id: user._id,
      name: name,
      email: email,
      codeId: codeId,
    }
  }

  async handleActive(verifyAuthDto: VerifyAuthDto) {
    const { id, code } = verifyAuthDto;
    const user = await this.userModel.findOne({
      _id: id,
      codeId: code
    });

    if (!user) {
      throw new BadRequestException('Mã code không hợp lệ.');
    }

    //check expire code
    const isBeforeCheck = dayjs().isBefore(user.codeExpired);
    if (isBeforeCheck) {
      await this.userModel.updateOne({_id: id}, {
        isActive: true,
      });
      return true;
    } else {
      throw new BadRequestException('Mã code đã hết hạn.');
    }
  }
}
